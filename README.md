# True Cost

True Cost is a local-first Manifest V3 Chrome extension for an evidence-first purchase decision bar. It reads the active eBay listing or Shopify product page and separates purchase information into:

- **Confirmed**: a numeric value visible on the current page.
- **Estimated**: a value calculated from an explicit estimate (reserved for future tariff/rate rules).
- **Unknown**: not visible or not safely parseable; never treated as zero.

The popup shows product price, shipping, page-visible tax/fees, a confirmed total, an optional estimate total, and the discovered return-policy source. Same-origin policy pages are read only after analysis and are summarized with visible return window, return-shipping responsibility, refund method, and exclusions. For a cross-origin policy, the user can open the source themselves and click **Analyze current policy page**; this reuses `activeTab` without adding host permissions. Each item keeps its source URL, original excerpt, and capture timestamp.

## Scope

- Default destination: Germany. France and the Netherlands are available as local settings.
- Display currencies: EUR, GBP, USD. The MVP does not fetch FX rates; mixed currencies are not summed.
- Site adapters: eBay and Shopify-style product pages.
- No price database, external AI, affiliate links, backend, automatic purchase, account orders, cookies, CAPTCHA bypass, or tax/legal guarantee.

## Support Matrix

| Page | Supported behavior | Fails closed when |
| --- | --- | --- |
| eBay `/itm/` listing | Exact visible price, free/numeric shipping, explicit numeric tax, return link | Price is a range, shipping/tax are deferred, or the page is search/category content |
| Shopify `/products/` page | Visible selected price first, then Product JSON-LD; shipping/tax evidence; return link | No product signal exists or costs are not explicit |
| Same-origin return policy | Product analysis may read the linked public policy page | Fetch fails or policy terms are not recognized |
| Cross-origin return policy | User opens the policy page and explicitly analyzes the current tab | Current page contains no recognized return-policy terms |
| Other pages | No total is produced | Always; the popup shows a clear unsupported/empty state |

## Install Unpacked

1. Run `npm install` if Node package metadata needs to be initialized. This project has no runtime dependencies.
2. Run `npm run build`.
3. Open `chrome://extensions` and enable Developer mode.
4. Choose **Load unpacked** and select the generated `dist/` directory.
5. Open an eBay listing or Shopify product page, click the True Cost toolbar icon, choose the destination/currency, and click **Analyze current page**.

## Development

```bash
npm test
npm run lint
npm run build
npm run check:package
```

The test suite uses Node's built-in test runner and exercises the same dependency-free core module injected into the page. Desensitized fixtures in `tests/fixtures/` cover eBay listings/search, Shopify products/collections, structured-data conflicts, missing costs, return links, and policy-only pages. GitHub Actions runs install, test, lint, build, and package checks on every push and pull request.

`npm run check:package` verifies that source and `dist/` match, manifest entry files exist, and the built package does not request `all_urls`, cookies, history, `webRequest`, or wildcard host access.

## Manual Test Matrix

- eBay listing with visible price and shipping: confirmed product and shipping rows, calculated confirmed total.
- eBay listing with no visible shipping: shipping is unknown and excluded from the confirmed total.
- Shopify product with JSON-LD `Product`/`Offer`: product price is extracted from structured data.
- Store with a same-origin return policy: source URL and policy fields are shown when rules are visible.
- Store with a cross-origin return policy: open the policy URL, reopen True Cost, and click **Analyze current policy page**.
- Unsupported page such as a news article: explicit unsupported empty state, no broad permission request.
- Change country/currency, close the popup, reopen it: settings remain in local storage.

## Known Limitations

- Tax, customs, payment fees, membership prices, address-based shipping, and variant changes may only appear at checkout and therefore remain unknown.
- Cross-origin policy pages are linked but not fetched by the MVP.
- Policy-only analysis does not merge results back into an earlier product snapshot; it displays the active policy page as a separate local result.
- The MVP does not convert currencies or maintain tariff/rate data.
- DOM selectors are intentionally conservative and may require a site adapter update when merchants change layouts.
