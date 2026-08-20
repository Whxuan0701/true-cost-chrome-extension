const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { parseHTML } = require("linkedom");

const core = require("../src/core.js");
const CAPTURED_AT = "2026-08-20T10:00:00.000Z";

test("eBay fixture extracts exact price, free shipping, explicit VAT, and same-origin return link", () => {
  const analysis = analyzeFixture("ebay-confirmed.html", "https://www.ebay.de/itm/123456");
  assert.equal(analysis.supported, true);
  assert.equal(analysis.adapter, "ebay");
  assert.equal(evidence(analysis, "Product").value, 119.99);
  assert.equal(evidence(analysis, "Shipping").value, 0);
  assert.equal(evidence(analysis, "Shipping").status, "confirmed");
  assert.equal(evidence(analysis, "Tax").value, 22.8);
  assert.equal(analysis.confirmedTotal, 142.79);
  assert.equal(analysis.policy.sourceUrl, "https://www.ebay.de/help/returns");
});

test("eBay price range, missing shipping, and checkout tax remain unknown without a false total", () => {
  const analysis = analyzeFixture("ebay-range.html", "https://www.ebay.de/itm/987654");
  assert.equal(evidence(analysis, "Product").status, "unknown");
  assert.equal(evidence(analysis, "Shipping").status, "unknown");
  assert.equal(evidence(analysis, "Tax").status, "unknown");
  assert.equal(analysis.confirmedTotal, null);
  assert.deepEqual(new Set(analysis.unknownLabels), new Set(["Product", "Shipping", "Tax"]));
  assert.equal(analysis.policy.sourceUrl, "https://policies.example.test/returns");
});

test("Shopify fixture prefers the visible selected price over stale JSON-LD", () => {
  const analysis = analyzeFixture("shopify-confirmed.html", "https://shop.example.test/products/workshop-drill");
  assert.equal(analysis.supported, true);
  assert.equal(evidence(analysis, "Product").value, 119);
  assert.match(evidence(analysis, "Product").excerpt, /€119\.00/);
  assert.equal(evidence(analysis, "Shipping").value, 0);
  assert.equal(evidence(analysis, "Tax").value, 22.61);
  assert.equal(analysis.confirmedTotal, 141.61);
  assert.equal(analysis.policy.sourceUrl, "https://shop.example.test/policies/refund-policy");
});

test("Shopify missing shipping, unknown tax, and no return link remain explicit", () => {
  const analysis = analyzeFixture("shopify-missing.html", "https://shop.example.test/products/usb-c-dock");
  assert.equal(evidence(analysis, "Product").value, 49);
  assert.equal(evidence(analysis, "Shipping").status, "unknown");
  assert.equal(evidence(analysis, "Tax").status, "unknown");
  assert.equal(analysis.confirmedTotal, 49);
  assert.equal(analysis.totalStatus, "unknown");
  assert.equal(analysis.policy.sourceUrl, null);
});

test("eBay search and Shopify collection fixtures return a clear non-product empty state", () => {
  const ebay = analyzeFixture("ebay-search.html", "https://www.ebay.de/sch/i.html?_nkw=desk+lamp");
  const shopify = analyzeFixture("shopify-collection.html", "https://shop.example.test/collections/office");
  for (const analysis of [ebay, shopify]) {
    assert.equal(analysis.supported, false);
    assert.equal(analysis.confirmedTotal, null);
    assert.match(analysis.emptyReason, /product page/i);
    assert.deepEqual(analysis.evidence, []);
  }
});

test("a user-opened cross-domain policy page can be analyzed with current-tab evidence", () => {
  const analysis = analyzePolicyFixture("policy-cross-domain.html", "https://policies.example.test/returns");
  assert.equal(analysis.supported, true);
  assert.equal(analysis.policyOnly, true);
  assert.equal(analysis.adapter, "policy");
  assert.equal(analysis.policy.deadlineDays, 30);
  assert.match(analysis.policy.returnShipping, /buyer pays/i);
  assert.match(analysis.policy.refundMethod, /original payment/i);
  assert.equal(analysis.policy.sourceUrl, "https://policies.example.test/returns");
  assert.equal(analysis.evidence[0].capturedAt, CAPTURED_AT);
});

test("analyze current policy page rejects pages without return-policy signals", () => {
  const analysis = analyzePolicyFixture("policy-unrelated.html", "https://policies.example.test/news");
  assert.equal(analysis.supported, false);
  assert.equal(analysis.policyOnly, true);
  assert.match(analysis.emptyReason, /policy terms/i);
  assert.deepEqual(analysis.evidence, []);
});

function analyzeFixture(name, href) {
  const html = readFileSync(join(__dirname, "fixtures", name), "utf8");
  const { document } = parseHTML(html);
  const url = new URL(href);
  return core.extractPage(document, { href: url.href, hostname: url.hostname, pathname: url.pathname }, CAPTURED_AT);
}

function evidence(analysis, label) {
  const item = analysis.evidence.find((entry) => entry.label === label);
  assert.ok(item, `Expected ${label} evidence`);
  assert.equal(item.capturedAt, CAPTURED_AT);
  assert.ok(item.sourceUrl);
  return item;
}

function analyzePolicyFixture(name, href) {
  const html = readFileSync(join(__dirname, "fixtures", name), "utf8");
  const { document } = parseHTML(html);
  const url = new URL(href);
  return core.extractPolicyPage(document, { href: url.href }, CAPTURED_AT);
}
