(function () {
  if (globalThis.__trueCostContentReady) return;
  globalThis.__trueCostContentReady = true;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "ANALYZE_POLICY_PAGE") {
      const capturedAt = new Date().toISOString();
      const analysis = globalThis.TrueCostCore.extractPolicyPage(document, window.location, capturedAt);
      sendResponse({ type: "ANALYSIS_RESULT", analysis });
      return undefined;
    }
    if (message?.type !== "ANALYZE") return undefined;
    analyze().then((analysis) => sendResponse({ type: "ANALYSIS_RESULT", analysis }));
    return true;
  });

  async function analyze() {
    const capturedAt = new Date().toISOString();
    const analysis = globalThis.TrueCostCore.extractPage(document, window.location, capturedAt);
    if (!analysis.supported || !analysis.policy.sourceUrl) return analysis;
    const policyUrl = analysis.policy.sourceUrl;
    try {
      const target = new URL(policyUrl, window.location.href);
      if (target.origin !== window.location.origin) return analysis;
      const response = await fetch(target.href, { credentials: "same-origin" });
      if (!response.ok) return analysis;
      const html = await response.text();
      const parsed = new DOMParser().parseFromString(html, "text/html");
      parsed.querySelectorAll("script,style,noscript,svg").forEach((node) => node.remove());
      const policyText = parsed.body?.innerText || parsed.body?.textContent || "";
      analysis.policy = globalThis.TrueCostCore.parsePolicyText(policyText, target.href);
      analysis.policy.capturedAt = capturedAt;
      analysis.evidence.push({
        kind: "policy",
        label: "Return policy",
        value: null,
        currency: null,
        status: analysis.policy.status,
        sourceUrl: target.href,
        excerpt: analysis.policy.excerpt,
        capturedAt
      });
    } catch {
      // Keep the discovered policy URL with unknown fields when fetch is unavailable.
    }
    return analysis;
  }
})();
