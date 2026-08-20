(function () {
  const DEFAULT_SETTINGS = { country: "DE", currency: "EUR" };
  const elements = {
    country: document.querySelector("#country"),
    currency: document.querySelector("#currency"),
    analyze: document.querySelector("#analyze"),
    analyzePolicy: document.querySelector("#analyze-policy"),
    status: document.querySelector("#status"),
    empty: document.querySelector("#empty-state"),
    result: document.querySelector("#result"),
    badge: document.querySelector("#adapter-badge"),
    title: document.querySelector("#product-title"),
    totalStatus: document.querySelector("#total-status"),
    confirmed: document.querySelector("#confirmed-total"),
    estimated: document.querySelector("#estimated-total"),
    totalNote: document.querySelector("#total-note"),
    costSummary: document.querySelector("#cost-summary"),
    costEvidenceSection: document.querySelector("#cost-evidence-section"),
    evidence: document.querySelector("#evidence-list"),
    policy: document.querySelector("#policy-card")
  };

  let settings = { ...DEFAULT_SETTINGS };
  init();

  async function init() {
    const saved = await chrome.storage.local.get(["trueCostSettings", "trueCostLastAnalysis"]);
    settings = { ...DEFAULT_SETTINGS, ...(saved.trueCostSettings || {}) };
    elements.country.value = settings.country;
    elements.currency.value = settings.currency;
    if (saved.trueCostLastAnalysis) render(saved.trueCostLastAnalysis);
    elements.country.addEventListener("change", saveSettings);
    elements.currency.addEventListener("change", saveSettings);
    elements.analyze.addEventListener("click", analyzeCurrentTab);
    elements.analyzePolicy.addEventListener("click", analyzeCurrentPolicyPage);
  }

  async function saveSettings() {
    settings = { country: elements.country.value, currency: elements.currency.value };
    await chrome.storage.local.set({ trueCostSettings: settings });
    setStatus(`Destination set to ${settings.country}.`);
  }

  async function analyzeCurrentTab() {
    elements.analyze.disabled = true;
    setStatus("Reading the active page…");
    try {
      await saveSettings();
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !/^https?:/i.test(tab.url || "")) throw new Error("Open an eBay or Shopify page in a regular browser tab first.");
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["src/core.js", "src/content.js"] });
      const response = await chrome.tabs.sendMessage(tab.id, { type: "ANALYZE", settings });
      const analysis = response?.analysis;
      if (!analysis) throw new Error("The page did not return an analysis.");
      await chrome.storage.local.set({ trueCostLastAnalysis: analysis });
      render(analysis);
      setStatus(analysis.supported ? "Analysis captured locally." : analysis.emptyReason);
    } catch (error) {
      elements.empty.hidden = false;
      elements.result.hidden = true;
      setStatus(error.message || "Could not analyze this page.");
    } finally {
      elements.analyze.disabled = false;
    }
  }

  async function analyzeCurrentPolicyPage() {
    elements.analyzePolicy.disabled = true;
    setStatus("Reading return-policy terms from the active page…");
    try {
      const tab = await activeHttpTab();
      await injectAnalyzer(tab.id);
      const response = await chrome.tabs.sendMessage(tab.id, { type: "ANALYZE_POLICY_PAGE" });
      const analysis = response?.analysis;
      if (!analysis) throw new Error("The page did not return a policy analysis.");
      await chrome.storage.local.set({ trueCostLastAnalysis: analysis });
      render(analysis);
      setStatus(analysis.supported ? "Policy evidence captured locally." : analysis.emptyReason);
    } catch (error) {
      elements.empty.hidden = false;
      elements.result.hidden = true;
      setStatus(error.message || "Could not analyze this policy page.");
    } finally {
      elements.analyzePolicy.disabled = false;
    }
  }

  function render(analysis) {
    if (!analysis.supported) {
      elements.empty.hidden = false;
      elements.result.hidden = true;
      elements.badge.textContent = "Unsupported page";
      elements.badge.className = "badge muted";
      return;
    }
    elements.empty.hidden = true;
    elements.result.hidden = false;
    elements.badge.textContent = analysis.adapter;
    elements.badge.className = "badge";
    elements.title.textContent = analysis.title || "Untitled product";
    elements.totalStatus.textContent = statusLabel(analysis.totalStatus);
    elements.totalStatus.className = `status-chip ${analysis.totalStatus}`;
    elements.costSummary.hidden = Boolean(analysis.policyOnly);
    elements.totalNote.hidden = Boolean(analysis.policyOnly);
    elements.costEvidenceSection.hidden = Boolean(analysis.policyOnly);
    if (analysis.policyOnly) {
      elements.totalStatus.textContent = statusLabel(analysis.policy?.status);
      elements.totalStatus.className = `status-chip ${analysis.policy?.status || "unknown"}`;
      elements.policy.innerHTML = renderPolicy(analysis.policy);
      return;
    }
    elements.confirmed.textContent = formatTotal(analysis.confirmedTotal, analysis.currency);
    elements.estimated.textContent = analysis.estimatedTotal !== null && analysis.estimatedTotal !== analysis.confirmedTotal
      ? `With estimates: ${formatTotal(analysis.estimatedTotal, analysis.currency)}` : "";
    elements.totalNote.textContent = analysis.unknownLabels?.length
      ? `Unknown: ${analysis.unknownLabels.join(", ")}. The confirmed total does not include these items.`
      : `Destination: ${settings.country}. Values remain in the page currency; no FX rate is fetched locally.`;
    elements.evidence.innerHTML = (analysis.evidence || []).map(renderEvidence).join("");
    elements.policy.innerHTML = renderPolicy(analysis.policy);
  }

  function renderEvidence(item) {
    const value = item.value === null ? "Unknown" : formatTotal(item.value, item.currency);
    const captured = item.capturedAt ? new Date(item.capturedAt).toLocaleString() : "Unknown time";
    const source = item.sourceUrl ? `<a href="${escapeAttribute(item.sourceUrl)}" target="_blank" rel="noreferrer">Source</a>` : "No source";
    return `<article class="evidence-item"><div class="evidence-top"><span class="evidence-label">${escapeHtml(item.label)}</span><span class="evidence-value">${escapeHtml(value)}</span></div><div class="evidence-meta"><span class="evidence-status ${item.status}">${statusLabel(item.status)}</span><span>${escapeHtml(captured)}</span><span>${source}</span></div><p>${escapeHtml(item.excerpt || "No excerpt available.")}</p></article>`;
  }

  function renderPolicy(policy) {
    if (!policy?.sourceUrl) return `<p>No return policy link was found. Deadline, fees, refund method, and exclusions are unknown.</p>`;
    const source = `<a href="${escapeAttribute(policy.sourceUrl)}" target="_blank" rel="noreferrer">Open policy source</a>`;
    const fields = [
      ["Return window", policy.deadlineDays === null ? "Unknown" : `${policy.deadlineDays} days`],
      ["Return shipping", policy.returnShipping || "Unknown"],
      ["Refund method", policy.refundMethod || "Unknown"],
      ["Exclusions", policy.exclusions?.length ? policy.exclusions.join("; ") : "Unknown"]
    ];
    return `<div class="evidence-meta"><span class="evidence-status ${policy.status}">${statusLabel(policy.status)}</span>${source}</div><div class="policy-grid">${fields.map(([label, value]) => `<div class="policy-field"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}</div><p>${escapeHtml(policy.excerpt || "No policy text was available.")}</p>`;
  }

  function formatTotal(amount, currency) {
    if (amount === null || amount === undefined || !currency) return "Unknown";
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  }

  function statusLabel(status) {
    return ({ confirmed: "CONFIRMED", estimated: "ESTIMATED", unknown: "UNKNOWN" })[status] || "UNKNOWN";
  }

  function setStatus(message) { elements.status.textContent = message; }
  async function activeHttpTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/i.test(tab.url || "")) throw new Error("Open a regular HTTP or HTTPS page first.");
    return tab;
  }
  async function injectAnalyzer(tabId) {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["src/core.js", "src/content.js"] });
  }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]); }
  function escapeAttribute(value) { return escapeHtml(value); }
})();
