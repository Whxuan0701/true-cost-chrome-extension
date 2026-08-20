# True Cost MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and publish a local-first MV3 Chrome extension that analyzes eBay and Shopify product pages for evidence-backed current cost and return risk.

**Architecture:** A popup injects `src/core.js` and `src/content.js` into the active tab using `activeTab` and `scripting`. Pure core functions normalize money, sum confirmed/estimated items, parse return policy text, and extract eBay/Shopify DOM data; popup UI renders the returned evidence and stores settings locally.

**Tech Stack:** Plain JavaScript, HTML, CSS, Chrome Manifest V3, Node.js built-in test runner, Node syntax checks, Node build script.

**Spec:** `docs/superpowers/specs/2026-08-20-true-cost-design.md`

## Global Constraints

- Destination defaults to Germany and is configurable.
- Results must be `confirmed`, `estimated`, or `unknown`.
- Every result includes source URL, original excerpt, and capture timestamp.
- No all-sites permission, external AI, affiliate links, backend, automatic checkout, account orders, cookies, CAPTCHA bypass, or legal/tax guarantee.

### Task 1: Project shell and failing test suite

**Files:**
- Create: `package.json`
- Create: `manifest.json`
- Create: `tests/core.test.js`
- Create: `scripts/build.mjs`
- Create: `scripts/lint.mjs`

**Interfaces:** Tests import `src/core.js`; build copies `manifest.json` and `src/` into `dist/`.

- [ ] Write tests for money parsing, total calculation, policy parsing, adapter detection, and adapter extraction before implementing `src/core.js`.
- [ ] Run `npm test` and verify it fails because `src/core.js` does not exist.
- [ ] Add the minimal package scripts, MV3 manifest, and build/lint entry points.
- [ ] Run the failing tests again and confirm the failure is a missing implementation, not a test syntax error.

### Task 2: Core money and evidence rules

**Files:**
- Create: `src/core.js`
- Test: `tests/core.test.js`

**Interfaces:** `parseMoney(text, hintCurrency)`, `calculateTotals(items)`, `makeEvidence(input)`, and `normalizeCurrency(code)`.

- [ ] Implement symbol/code parsing for EUR, GBP, USD, and ambiguous values as unknown.
- [ ] Implement totals that sum confirmed values into `confirmedTotal`, estimated values into `estimatedTotal`, and preserve unknown items without treating them as zero.
- [ ] Run the focused tests and confirm they pass.

### Task 3: Policy rules and site adapters

**Files:**
- Modify: `src/core.js`
- Test: `tests/core.test.js`

**Interfaces:** `parsePolicyText(text, sourceUrl)`, `detectAdapter(document, location)`, and `extractPage(document, location, capturedAt)`.

- [ ] Add tests for English/German return windows, return-shipping responsibility, refund method, exclusions, eBay selectors, Shopify JSON-LD, and unsupported pages.
- [ ] Run the new tests and confirm they fail for missing policy/adapter behavior.
- [ ] Implement regex rules with original excerpts and explicit unknown values.
- [ ] Implement eBay and Shopify extraction with semantic selectors and visible-text fallbacks.
- [ ] Run all tests and confirm they pass.

### Task 4: Content analyzer and popup UI

**Files:**
- Create: `src/content.js`
- Create: `src/popup.html`
- Create: `src/popup.css`
- Create: `src/popup.js`
- Modify: `manifest.json`

**Interfaces:** Content message `{type: "ANALYZE", settings}` returns `{type: "ANALYSIS_RESULT", analysis}`; popup stores `trueCostSettings` and `trueCostLastAnalysis` in `chrome.storage.local`.

- [ ] Implement content message handling and same-origin policy fetch with graceful failure.
- [ ] Implement popup settings, active-tab injection, analyze/refresh controls, unsupported empty state, cost rows, evidence rows, and policy rows.
- [ ] Run lint and build, then inspect generated `dist/` files.

### Task 5: Documentation and manual verification

**Files:**
- Create: `README.md`
- Create: `PRIVACY.md`
- Modify: `manifest.json` if documentation links need metadata.

- [ ] Document install, supported pages, result semantics, permissions, manual test cases, and known limitations.
- [ ] Run `npm test`, `npm run lint`, and `npm run build` from a clean working tree state.
- [ ] Load `dist/` unpacked if Chrome manual loading is available; otherwise report that manual loading was not possible.

### Task 6: GitHub publication

**Files:** All task outputs only.

- [ ] Inspect `gh auth status` and `gh repo list Whxuan0701` before creating anything.
- [ ] Create `Whxuan0701/true-cost-chrome-extension` only if it does not exist.
- [ ] Create a feature branch if the repository default branch is checked out locally; commit only task files.
- [ ] Push the verified branch and report repository URL, branch, commit, and any remote limitation.
