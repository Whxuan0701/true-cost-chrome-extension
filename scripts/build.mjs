import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

const root = new URL("../", import.meta.url).pathname;
const dist = join(root, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
await cp(join(root, "manifest.json"), join(dist, "manifest.json"));
await cp(join(root, "src"), join(dist, "src"), { recursive: true });
console.log("build: generated dist/ for unpacked Chrome extension loading");
