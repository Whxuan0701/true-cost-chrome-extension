import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const sourceDir = new URL("../src/", import.meta.url);
const scriptDir = new URL("./", import.meta.url);
const sourceEntries = await readdir(sourceDir, { withFileTypes: true });
const scriptEntries = await readdir(scriptDir, { withFileTypes: true });
const files = [
  ...sourceEntries.filter((entry) => entry.isFile() && entry.name.endsWith(".js")).map((entry) => join(sourceDir.pathname, entry.name)),
  ...scriptEntries.filter((entry) => entry.isFile() && entry.name.endsWith(".mjs")).map((entry) => join(scriptDir.pathname, entry.name))
];

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log(`lint: checked ${files.length} JavaScript files`);
