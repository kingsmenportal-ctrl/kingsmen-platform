import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const read = async (path) => readFile(new URL(path, root), "utf8");

const manifest = JSON.parse(await read("apps/web/package.json"));
const lock = JSON.parse(await read("apps/web/package-lock.json"));
const netlify = await read("netlify.toml");

const expected = {
  next: "15.5.31",
  react: "19.2.9",
  "react-dom": "19.2.9"
};

for (const [name, version] of Object.entries(expected)) {
  assert.equal(manifest.dependencies?.[name], version, `apps/web/package.json must pin ${name} to ${version}`);
  assert.equal(lock.packages?.[""]?.dependencies?.[name], version, `web lock root must match pinned ${name} ${version}`);
  assert.equal(lock.packages?.[`node_modules/${name}`]?.version, version, `resolved ${name} must be ${version}`);
}

assert.equal(lock.packages?.["node_modules/@next/env"]?.version, expected.next, "resolved @next/env must match patched Next.js");
const swcPackages = Object.entries(lock.packages ?? {}).filter(([name]) => name.startsWith("node_modules/@next/swc-"));
assert.ok(swcPackages.some(([name]) => name.includes("linux-x64-gnu")), "lockfile must include the Linux x64 GNU SWC package used by CI");
for (const [name, entry] of swcPackages) {
  assert.equal(entry.version, expected.next, `${name} must match the patched Next.js version`);
}

for (const name of ["next", "react", "react-dom"]) {
  assert.notEqual(manifest.dependencies?.[name], "latest", `${name} must not use a floating latest tag`);
}

assert.ok(netlify.includes('package = "@netlify/plugin-nextjs"'), "Netlify must declare its Next.js adapter in netlify.toml");
assert.ok(!manifest.dependencies?.["@netlify/plugin-nextjs"] && !manifest.devDependencies?.["@netlify/plugin-nextjs"],
  "Netlify's adapter should be managed by Netlify build configuration, not shipped as an application dependency");

console.log("PASS patched Next.js/React dependency baseline (manifest + CI-resolved lockfile; Netlify adapter runtime version still requires build-log verification)");
