(function (root, factory) {
  const api = factory();
  root.TrueCostCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const CURRENCY_SYMBOLS = { "€": "EUR", "£": "GBP", "$": "USD" };
  const CURRENCIES = new Set(["EUR", "GBP", "USD"]);

  function normalizeCurrency(code) {
    const normalized = String(code || "").trim().toUpperCase();
    return CURRENCIES.has(normalized) ? normalized : null;
  }

  function parseMoney(text, hintCurrency) {
    const raw = String(text || "").trim();
    if (!raw) return { amount: null, currency: null, raw };
    const codeMatch = raw.match(/\b(EUR|GBP|USD)\b/i);
    const symbolMatch = raw.match(/[€£$]/);
    const currency = normalizeCurrency(codeMatch?.[1]) || CURRENCY_SYMBOLS[symbolMatch?.[0]] || normalizeCurrency(hintCurrency);
    if (!currency) return { amount: null, currency: null, raw };
    const explicitValues = raw.match(/(?:EUR|GBP|USD|[€£$])\s*[0-9][0-9.,]*/gi) || [];
    if (explicitValues.length > 1) return { amount: null, currency, raw };
    const numberText = raw.replace(/[^0-9,.-]/g, "");
    if (!numberText || !/[0-9]/.test(numberText)) return { amount: null, currency, raw };
    const lastComma = numberText.lastIndexOf(",");
    const lastDot = numberText.lastIndexOf(".");
    let normalizedNumber = numberText;
    if (lastComma > lastDot) {
      normalizedNumber = numberText.replace(/\./g, "").replace(",", ".");
    } else {
      normalizedNumber = numberText.replace(/,/g, "");
    }
    const amount = Number.parseFloat(normalizedNumber);
    return { amount: Number.isFinite(amount) ? amount : null, currency, raw };
  }

  function makeEvidence(input) {
    return {
      kind: input.kind || "fee",
      label: input.label || "Unknown",
      value: Number.isFinite(input.value) ? input.value : null,
      currency: normalizeCurrency(input.currency),
      status: ["confirmed", "estimated", "unknown"].includes(input.status) ? input.status : "unknown",
      sourceUrl: input.sourceUrl || "",
      excerpt: String(input.excerpt || "").trim().slice(0, 280),
      capturedAt: input.capturedAt || new Date().toISOString()
    };
  }

  function calculateTotals(items) {
    const evidence = items.map(makeEvidence);
    const currencies = [...new Set(evidence.map((item) => item.currency).filter(Boolean))];
    if (currencies.length > 1) {
      return { currency: null, confirmedTotal: null, estimatedTotal: null, unknownLabels: evidence.filter((item) => item.status === "unknown").map((item) => item.label), status: "unknown", reason: "Mixed currency values cannot be summed locally." };
    }
    const currency = currencies[0] || null;
    const confirmedItems = evidence.filter((item) => item.status === "confirmed" && Number.isFinite(item.value));
    const estimatedItems = evidence.filter((item) => item.status === "estimated" && Number.isFinite(item.value));
    const confirmedTotal = confirmedItems.length ? round(confirmedItems.reduce((sum, item) => sum + item.value, 0)) : null;
    const estimatedTotal = confirmedItems.length || estimatedItems.length
      ? round((confirmedTotal || 0) + estimatedItems.reduce((sum, item) => sum + item.value, 0))
      : null;
    const unknownLabels = evidence.filter((item) => item.status === "unknown" || !Number.isFinite(item.value)).map((item) => item.label);
    const status = unknownLabels.length ? (estimatedItems.length ? "estimated" : "unknown") : (estimatedItems.length ? "estimated" : "confirmed");
    return { currency, confirmedTotal, estimatedTotal, unknownLabels, status, reason: unknownLabels.length ? "Some cost items were not confirmed." : null };
  }

  function parsePolicyText(text, sourceUrl) {
    const normalized = String(text || "").replace(/\s+/g, " ").trim();
    const deadlineMatch = normalized.match(/(?:within|return(?:s)? in|up to|within the next)\s+(\d{1,3})\s*(?:calendar\s*)?days?|\b(\d{1,3})\s*(?:-day|days?)\b|\b(\d{1,3})\s*Tagen?\b|\b(\d{1,3})\s*Tage\b/i);
    const deadlineDays = deadlineMatch ? Number(deadlineMatch[1] || deadlineMatch[2] || deadlineMatch[3] || deadlineMatch[4]) : null;
    const returnShipping = findSentence(normalized, [
      /buyer pays(?: for)? return shipping/i,
      /customer is responsible for return shipping/i,
      /free return shipping/i,
      /kostenlose rücksendung/i,
      /käufer trägt die kosten der rücksendung/i,
      /rücksendekosten trägt der käufer/i
    ]);
    const refundMethod = findSentence(normalized, [
      /original payment method/i,
      /same payment method/i,
      /refund(?:ed)? to your card/i,
      /ursprünglichen zahlungsmethode/i,
      /zurückerstattung auf das ursprüngliche zahlungsmittel/i
    ]);
    const exclusions = uniqueSentences(normalized.split(/(?<=[.!?])\s+/).filter((sentence) => /final sale|non[- ]returnable|opened software|hygiene|vom umtausch ausgeschlossen|nicht zurückgenommen/i.test(sentence)).flatMap((sentence) => {
      const cleaned = sentence.replace(/\s+(?:are|is) excluded\.?$/i, "").trim();
      return cleaned.split(/\s+and\s+|,\s*/i).map((part) => part.trim()).filter(Boolean);
    }));
    const hasSignal = deadlineDays !== null || returnShipping !== null || refundMethod !== null || exclusions.length > 0;
    return {
      sourceUrl: sourceUrl || null,
      deadlineDays: Number.isFinite(deadlineDays) ? deadlineDays : null,
      returnShipping,
      refundMethod,
      exclusions,
      status: hasSignal ? "confirmed" : "unknown",
      excerpt: normalized.slice(0, 280)
    };
  }

  function detectAdapter(document, location) {
    const hostname = String(location?.hostname || "").toLowerCase();
    if (hostname.includes("ebay.")) return "ebay";
    const generator = document?.querySelector?.('meta[name="generator"]');
    const generatorText = String(generator?.content || generator?.textContent || "").toLowerCase();
    if (generatorText.includes("shopify") || String(location?.pathname || "").includes("/products/")) return "shopify";
    return "unsupported";
  }

  function extractPage(document, location, capturedAt) {
    const adapter = detectAdapter(document, location);
    const sourceUrl = String(location?.href || "");
    if (adapter === "unsupported") {
      return emptyAnalysis("unsupported", "This page is outside the MVP's eBay and Shopify adapters.");
    }
    if (!isProductPage(document, location, adapter)) {
      return emptyAnalysis(adapter, "This is not a supported product page.");
    }
    const bodyText = String(document?.body?.innerText || document?.body?.textContent || "").replace(/\s+/g, " ").trim();
    const title = String(document?.querySelector?.("h1")?.textContent || document?.title || "").trim();
    const evidence = [];
    const price = adapter === "shopify" ? shopifyPrice(document) : firstMoney(document, [
      '[data-testid="x-price-primary"]',
      ".x-price-primary",
      '[itemprop="price"]',
      "#prcIsum"
    ], bodyText);
    evidence.push(makeEvidence({ kind: "price", label: "Product", value: price.amount, currency: price.currency, status: price.amount === null ? "unknown" : "confirmed", sourceUrl, excerpt: price.raw || "Product price not found", capturedAt }));
    const shipping = findShipping(document, bodyText, price.currency);
    evidence.push(makeEvidence({ kind: "shipping", label: "Shipping", value: shipping.amount, currency: shipping.currency || price.currency, status: shipping.amount === null ? "unknown" : "confirmed", sourceUrl, excerpt: shipping.raw || "Shipping not shown on this page", capturedAt }));
    const tax = findLabeledMoney(bodyText, /sales tax|vat|tax included|mwst|mehrwertsteuer/i, price.currency);
    evidence.push(makeEvidence({ kind: "tax", label: "Tax", value: tax.amount, currency: tax.currency || price.currency, status: tax.amount === null ? "unknown" : "confirmed", sourceUrl, excerpt: tax.raw || "Tax not shown as a numeric value on this page", capturedAt }));
    const policyUrl = findPolicyUrl(document, sourceUrl);
    const totals = calculateTotals(evidence);
    return {
      supported: true,
      adapter,
      title,
      currency: totals.currency || price.currency || null,
      confirmedTotal: totals.confirmedTotal,
      estimatedTotal: totals.estimatedTotal,
      totalStatus: totals.status,
      unknownLabels: totals.unknownLabels,
      evidence,
      policy: parsePolicyText("", policyUrl),
      emptyReason: null
    };
  }

  function extractPolicyPage(document, location, capturedAt) {
    const sourceUrl = String(location?.href || "");
    const text = String(document?.body?.innerText || document?.body?.textContent || "").replace(/\s+/g, " ").trim();
    const policy = parsePolicyText(text, sourceUrl);
    policy.capturedAt = capturedAt;
    const base = {
      policyOnly: true,
      adapter: "policy",
      title: String(document?.querySelector?.("h1")?.textContent || document?.title || "Return policy").trim(),
      currency: null,
      confirmedTotal: null,
      estimatedTotal: null,
      totalStatus: "unknown",
      unknownLabels: [],
      policy
    };
    if (policy.status === "unknown") {
      return { ...base, supported: false, evidence: [], emptyReason: "No supported return-policy terms were found on this page." };
    }
    const evidence = [makeEvidence({ kind: "policy", label: "Return policy", status: policy.status, sourceUrl, excerpt: policy.excerpt, capturedAt })];
    return { ...base, supported: true, evidence, emptyReason: null };
  }

  function shopifyPrice(document) {
    const visible = firstMoney(document, ['[itemprop="price"]', '[data-product-price]', '.price-item--regular', '.price'], String(document?.body?.innerText || ""));
    if (visible.amount !== null) return visible;
    const script = document?.querySelector?.('script[type="application/ld+json"]');
    if (script?.textContent) {
      try {
        const data = JSON.parse(script.textContent);
        const product = Array.isArray(data) ? data.find((item) => item?.["@type"] === "Product") : data;
        const offer = Array.isArray(product?.offers) ? product.offers[0] : product?.offers;
        if (offer?.price) return parseMoney(`${offer.priceCurrency || ""} ${offer.price}`, offer.priceCurrency);
      } catch {
        // Fall through to visible price selectors.
      }
    }
    const metaAmount = document?.querySelector?.('meta[property="product:price:amount"]');
    const metaCurrency = document?.querySelector?.('meta[property="product:price:currency"]');
    return parseMoney(String(metaAmount?.content || ""), metaCurrency?.content);
  }

  function findShipping(document, bodyText, hintCurrency) {
    const selectors = ['[data-testid="ux-labels-textual-display"]', '[data-testid="shipping-section"]', '.shipping', '[data-shipping]'];
    for (const selector of selectors) {
      const nodes = document?.querySelectorAll?.(selector) || [];
      for (const node of nodes) {
        const raw = String(node?.textContent || "").replace(/\s+/g, " ").trim();
        if (/free shipping|free delivery|kostenloser versand|versandkostenfrei/i.test(raw)) return { amount: 0, currency: normalizeCurrency(hintCurrency), raw };
        const parsed = parseMoney(raw, hintCurrency);
        if (parsed.amount !== null) return parsed;
      }
    }
    const freeMatch = String(bodyText || "").match(/free shipping(?: to [^.]+)?|free delivery|kostenloser versand|versandkostenfrei/i);
    if (freeMatch) return { amount: 0, currency: normalizeCurrency(hintCurrency), raw: freeMatch[0] };
    return findLabeledMoney(bodyText, /shipping|delivery|versand|livraison/i, hintCurrency);
  }

  function firstMoney(document, selectors, fallbackText) {
    for (const selector of selectors) {
      const node = document?.querySelector?.(selector);
      const raw = String(node?.content || node?.textContent || "").trim();
      const parsed = parseMoney(raw);
      if (parsed.amount !== null) return parsed;
    }
    return findLabeledMoney(fallbackText, /price|preis|total/i, null);
  }

  function findLabeledMoney(text, labelPattern, hintCurrency) {
    const source = String(text || "");
    const match = source.match(new RegExp(`(?:${labelPattern.source})[^.]{0,90}?((?:EUR|GBP|USD)\\s*[0-9][0-9.,]*|[€£$]\\s*[0-9][0-9.,]*)`, labelPattern.flags.includes("i") ? "i" : ""));
    return match ? parseMoney(match[1], hintCurrency) : { amount: null, currency: null, raw: "" };
  }

  function findPolicyUrl(document, sourceUrl) {
    const anchors = document?.querySelectorAll?.("a[href]") || [];
    for (const anchor of anchors) {
      const text = String(anchor.textContent || anchor.ariaLabel || "").toLowerCase();
      const href = String(anchor.href || "");
      if (/return|refund|exchange|withdrawal|rückgabe|widerruf|retour/.test(`${text} ${href}`)) {
        try {
          const resolved = new URL(href, sourceUrl);
          return /^https?:$/.test(resolved.protocol) ? resolved.href : null;
        } catch { return null; }
      }
    }
    return null;
  }

  function isProductPage(document, location, adapter) {
    const pathname = String(location?.pathname || "");
    if (adapter === "ebay") return /\/itm\//i.test(pathname);
    if (/\/products\//i.test(pathname)) return true;
    const scripts = document?.querySelectorAll?.('script[type="application/ld+json"]') || [];
    return [...scripts].some((script) => {
      try {
        const data = JSON.parse(script.textContent || "null");
        const values = Array.isArray(data) ? data : [data];
        return values.some((value) => value?.["@type"] === "Product");
      } catch { return false; }
    });
  }

  function findSentence(text, patterns) {
    const sentences = String(text || "").split(/(?<=[.!?])\s+/);
    return sentences.find((sentence) => patterns.some((pattern) => pattern.test(sentence))) || null;
  }

  function uniqueSentences(sentences) {
    return [...new Set(sentences.map((sentence) => sentence.trim()).filter(Boolean))].slice(0, 4);
  }

  function emptyAnalysis(adapter, emptyReason) {
    return { supported: false, adapter, title: "", currency: null, confirmedTotal: null, estimatedTotal: null, totalStatus: "unknown", unknownLabels: [], evidence: [], policy: parsePolicyText("", null), emptyReason };
  }

  function round(value) {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  return { normalizeCurrency, parseMoney, makeEvidence, calculateTotals, parsePolicyText, detectAdapter, extractPage, extractPolicyPage };
});
