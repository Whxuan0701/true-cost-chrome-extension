# Privacy and Permissions

True Cost is designed to keep analysis on the device.

## Permissions

- `activeTab`: grants access only to the tab the user is actively analyzing.
- `scripting`: injects the analyzer after the user clicks the popup action.
- `storage`: stores destination settings and the latest local analysis.

The extension does not request `all_urls`, does not read cookies or browsing history, and does not inspect orders or account pages.

## Network Behavior

The content analyzer may fetch a publicly linked return-policy page only when it is same-origin with the active product page. No page content is sent to a server. Cross-origin policies are left as a source link with unknown fields.

## Interpretation

The extension is decision support. Prices, delivery charges, taxes, customs, refund timing, and return eligibility can change by address, seller, variant, membership, carrier, or local law. Values are labeled confirmed, estimated, or unknown and are not tax or legal advice.
