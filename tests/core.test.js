const test = require("node:test");
const assert = require("node:assert/strict");

const core = require("../src/core.js");

test("parses euro, pound, and dollar money with normalized currency", () => {
  assert.deepEqual(core.parseMoney("EUR 1.234,56"), { amount: 1234.56, currency: "EUR", raw: "EUR 1.234,56" });
  assert.deepEqual(core.parseMoney("£79.99"), { amount: 79.99, currency: "GBP", raw: "£79.99" });
  assert.deepEqual(core.parseMoney("$1,299.00"), { amount: 1299, currency: "USD", raw: "$1,299.00" });
});

test("does not guess currency for an unqualified number", () => {
  assert.deepEqual(core.parseMoney("1,299.00"), { amount: null, currency: null, raw: "1,299.00" });
});

test("sums confirmed values and separately tracks estimates and unknowns", () => {
  const result = core.calculateTotals([
    { label: "Product", value: 100, currency: "EUR", status: "confirmed" },
    { label: "Shipping", value: 10, currency: "EUR", status: "confirmed" },
    { label: "VAT estimate", value: 19, currency: "EUR", status: "estimated" },
    { label: "Handling fee", value: null, currency: "EUR", status: "unknown" }
  ]);
  assert.equal(result.currency, "EUR");
  assert.equal(result.confirmedTotal, 110);
  assert.equal(result.estimatedTotal, 129);
  assert.deepEqual(result.unknownLabels, ["Handling fee"]);
  assert.equal(result.status, "estimated");
});

test("refuses to sum mixed currencies", () => {
  const result = core.calculateTotals([
    { label: "Product", value: 100, currency: "EUR", status: "confirmed" },
    { label: "Shipping", value: 10, currency: "USD", status: "confirmed" }
  ]);
  assert.equal(result.confirmedTotal, null);
  assert.equal(result.status, "unknown");
  assert.match(result.reason, /currency/i);
});

test("parses return window, shipping payer, refund method, and exclusions", () => {
  const policy = core.parsePolicyText(
    "Returns accepted within 30 days. Buyer pays return shipping. Refund issued to original payment method. Final sale items and opened software are excluded.",
    "https://shop.example/returns"
  );
  assert.equal(policy.deadlineDays, 30);
  assert.match(policy.returnShipping, /buyer pays/i);
  assert.match(policy.refundMethod, /original payment/i);
  assert.deepEqual(policy.exclusions, ["Final sale items", "opened software"]);
  assert.equal(policy.status, "confirmed");
  assert.equal(policy.sourceUrl, "https://shop.example/returns");
  assert.ok(policy.excerpt.length > 0);
});

test("parses a German return window and leaves missing fields unknown", () => {
  const policy = core.parsePolicyText("Sie können die Ware innerhalb von 14 Tagen zurücksenden.", "https://shop.example/widerruf");
  assert.equal(policy.deadlineDays, 14);
  assert.equal(policy.returnShipping, null);
  assert.equal(policy.refundMethod, null);
  assert.equal(policy.status, "confirmed");
});

test("detects eBay and Shopify adapters and rejects unrelated pages", () => {
  assert.equal(core.detectAdapter({ querySelector: () => null }, { hostname: "www.ebay.de", pathname: "/itm/1" }), "ebay");
  assert.equal(core.detectAdapter({ querySelector: (selector) => selector === 'meta[name="generator"]' ? { content: "Shopify" } : null }, { hostname: "shop.example", pathname: "/products/desk" }), "shopify");
  assert.equal(core.detectAdapter({ querySelector: () => null }, { hostname: "news.example", pathname: "/story" }), "unsupported");
});

test("extracts an eBay page into evidence", () => {
  const document = createDocument({
    title: "Desk lamp",
    selectors: {
      '[data-testid="x-price-primary"]': "EUR 119.99",
      '[data-testid="ux-labels-textual-display"]': "Shipping EUR 9.99 VAT included",
      "h1": "Desk lamp",
      "a": ["Returns accepted within 30 days"]
    }
  });
  const analysis = core.extractPage(document, { hostname: "www.ebay.de", pathname: "/itm/1", href: "https://www.ebay.de/itm/1" }, "2026-08-20T00:00:00.000Z");
  assert.equal(analysis.adapter, "ebay");
  assert.equal(analysis.supported, true);
  assert.equal(analysis.title, "Desk lamp");
  assert.equal(analysis.confirmedTotal, 129.98);
  assert.equal(analysis.evidence.filter((item) => item.status === "confirmed").length, 2);
});

test("extracts a Shopify JSON-LD product and keeps missing shipping unknown", () => {
  const document = createDocument({
    title: "Workshop drill",
    jsonLd: { "@type": "Product", name: "Workshop drill", offers: { price: "249.00", priceCurrency: "EUR" } },
    selectors: { 'meta[name="generator"]': "Shopify", a: ["Refund policy"] }
  });
  const analysis = core.extractPage(document, { hostname: "shop.example", pathname: "/products/drill", href: "https://shop.example/products/drill" }, "2026-08-20T00:00:00.000Z");
  assert.equal(analysis.adapter, "shopify");
  assert.equal(analysis.confirmedTotal, 249);
  assert.deepEqual(analysis.policy.sourceUrl, "https://shop.example/returns");
  assert.equal(analysis.evidence.some((item) => item.label === "Shipping" && item.status === "unknown"), true);
});

function createDocument({ title, selectors = {}, jsonLd }) {
  const nodes = {};
  for (const [selector, value] of Object.entries(selectors)) {
    nodes[selector] = Array.isArray(value)
      ? value.map((text) => ({ textContent: text, href: text === "Refund policy" ? "/returns" : undefined }))
      : { textContent: value, content: value, href: undefined };
  }
  return {
    title,
    body: { innerText: Object.values(nodes).flat().map((node) => node.textContent).join(" ") },
    querySelector(selector) {
      if (selector === 'script[type="application/ld+json"]' && jsonLd) return { textContent: JSON.stringify(jsonLd) };
      return nodes[selector]?.[0] ?? nodes[selector] ?? null;
    },
    querySelectorAll(selector) {
      if (selector === 'a[href]') return nodes.a ?? [];
      return nodes[selector] ? (Array.isArray(nodes[selector]) ? nodes[selector] : [nodes[selector]]) : [];
    }
  };
}
