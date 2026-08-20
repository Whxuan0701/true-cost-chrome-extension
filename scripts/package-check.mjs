import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const root = new URL("../", import.meta.url).pathname;
const manifest = await readJson(join(root, "manifest.json"));
const distManifest = await readJson(join(root, "dist", "manifest.json"));
assert(JSON.stringify(distManifest) === JSON.stringify(manifest), "dist/manifest.json does not match manifest.json; run npm run build");

const requiredEntries = [
  manifest.action?.default_popup,
  "src/core.js",
  "src/content.js",
  "src/popup.js",
  "src/popup.css"
].filter(Boolean);

for (const entry of requiredEntries) {
  await assertFile(join(root, "dist", entry));
}

const sourceFiles = ["core.js", "content.js", "popup.js", "popup.css", "popup.html"];
for (const file of sourceFiles) {
  const source = await readFile(join(root, "src", file), "utf8");
  const built = await readFile(join(root, "dist", "src", file), "utf8");
  assert(source === built, `dist/src/${file} is stale; run npm run build`);
}

const declared = [
  ...(manifest.permissions || []),
  ...(manifest.optional_permissions || []),
  ...(manifest.host_permissions || []),
  ...(manifest.optional_host_permissions || [])
];
const forbidden = ["cookies", "history", "webRequest", "webRequestBlocking", "<all_urls>"];
for (const permission of forbidden) {
  assert(!declared.includes(permission), `Forbidden permission declared: ${permission}`);
}
assert(!declared.some((permission) => /^\*:\/\/\*\//.test(permission)), "Broad wildcard host permission declared");
assert(JSON.stringify(manifest).includes("activeTab"), "activeTab permission is required for user-initiated analysis");

console.log(`package-check: ${requiredEntries.length} entries present, source matches dist, permissions remain minimal`);

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

async function assertFile(path) {
  const value = await stat(path);
  assert(value.isFile() && value.size > 0, `Missing or empty package entry: ${path}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
