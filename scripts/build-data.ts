// Regenerates src/data/ca-counties.json from the us-atlas package
// (US Census Bureau cartographic boundaries, 1:10m, public domain).
// Run with: npm run data
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extractState } from "../src/geo/extract.ts";

const require = createRequire(import.meta.url);
const source = JSON.parse(
  readFileSync(require.resolve("us-atlas/counties-10m.json"), "utf8"),
);

const california = extractState(source, "06");
const out = new URL("../src/data/ca-counties.json", import.meta.url);
writeFileSync(out, JSON.stringify(california) + "\n");
console.log(
  `wrote ${california.arcs.length} arcs, ` +
    `${(california.objects.counties as { geometries: unknown[] }).geometries.length} counties`,
);
