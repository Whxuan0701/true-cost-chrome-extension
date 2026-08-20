# True Cost Chrome Extension MVP Design

## Goal

Build a local-first Manifest V3 Chrome extension that shows an evidence-first current total cost and return-risk decision bar for eBay product pages and compatible Shopify stores.

## Product Boundary

- The first destination is a configurable EU country, with Germany as the default.
- The first currency is EUR, with GBP and USD available for display.
- Results are always labeled `confirmed`, `estimated`, or `unknown`.
- Every extracted item has a source URL, a short original-text excerpt, and a capture timestamp.
- The MVP does not use a price database, external AI, affiliate links, cloud backend, account orders, cookies, automatic checkout, CAPTCHA bypass, or legal/tax guarantees.

## Architecture

The popup requests analysis for the active tab. With `activeTab` and `scripting`, it injects a shared core module and a content analyzer only after the user opens the popup and presses Analyze. The content analyzer reads visible page content and same-origin policy pages, normalizes the result into evidence objects, and returns it to the popup. Settings and the last result are stored in `chrome.storage.local`; no page data is sent off-device.

The shared core is a dependency-free UMD-style module. It exposes money parsing, total calculation, policy extraction, site detection, and adapter extraction so Node tests exercise the same behavior used in the extension.

## Data Model

```text
Evidence {
  kind: price | shipping | tax | fee | policy,
  label: string,
  value: number | null,
  currency: string | null,
  status: confirmed | estimated | unknown,
  sourceUrl: string,
  excerpt: string,
  capturedAt: ISO timestamp
}

Analysis {
  supported: boolean,
  adapter: ebay | shopify | generic | unsupported,
  title: string,
  currency: string | null,
  confirmedTotal: number | null,
  estimatedTotal: number | null,
  evidence: Evidence[],
  policy: PolicySummary,
  emptyReason: string | null
}

PolicySummary {
  sourceUrl: string | null,
  deadlineDays: number | null,
  returnShipping: string | null,
  refundMethod: string | null,
  exclusions: string[],
  status: confirmed | estimated | unknown,
  excerpt: string
}
```

## Components

- `src/core.js`: pure parsing, calculation, policy rules, adapter detection, and DOM extraction helpers.
- `src/content.js`: receives an analysis request, runs the adapter, fetches same-origin policy HTML when a policy link is found, and returns `Analysis`.
- `src/popup.html`, `src/popup.css`, `src/popup.js`: settings, analyze action, empty state, cost breakdown, evidence and policy rendering.
- `manifest.json`: MV3 permissions limited to `activeTab`, `scripting`, and `storage`.
- `scripts/build.mjs`: copies the extension into `dist/` and validates required files.
- `scripts/lint.mjs`: runs `node --check` against JavaScript sources.

## Site Adapters

The eBay adapter uses stable semantic selectors and visible text fallbacks for price, shipping, tax, title, and policy links. The Shopify adapter uses JSON-LD Product data, `product:price:amount`, itemprop attributes, `/products/` URLs, Shopify generator metadata, and visible policy links. Unsupported pages return a clear state and do not request broader permissions.

## Error Handling

- Missing or ambiguous money is `unknown`, never zero.
- Mixed currencies are not summed; the UI explains that a conversion source is not available in the local-only MVP.
- Policy fetch failures retain the discovered source URL and show unknown fields.
- Dynamic pages are sampled at analysis time; the popup provides a refresh action.
- Cross-origin policy pages are linked but not fetched by the MVP.

## Testing Strategy

Node's built-in test runner covers money parsing, currency normalization, confirmed/estimated/unknown total handling, policy deadline/shipping/refund/exclusion rules, eBay and Shopify adapter extraction, and unsupported-page behavior. A build check validates the unpacked `dist/` shape. Manual testing covers loading `dist/` in `chrome://extensions`, eBay pages, a Shopify product page, an unsupported page, and settings persistence.

## Privacy and Compliance

The extension analyzes only the active tab after an explicit user action. It stores settings and the latest local result, does not read cookies or orders, and makes no network request except a same-origin fetch for a publicly linked policy page. It displays estimates with source/time labels and includes a disclaimer that tax, customs, and return outcomes can vary.

## Success Criteria

- `npm test`, `npm run lint`, and `npm run build` pass.
- Core tests cover all required behaviors and pass without browser mocks.
- Unsupported pages have an explicit empty state.
- The generated extension can be loaded unpacked from `dist/` with no broad host permission.
