#!/usr/bin/env node
// Local only: write public/data-{name}.json and merge every data-*.json into data.json.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectDaily } from "./ccusage-daily.mjs";
import { readJson } from "./config.mjs";
import { buildActivities, keepHighest, mergeMachines } from "./heatmap-data.mjs";
import { machineFile, pickMachineName } from "./machine-name.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);

const outDir = resolve(flag("--dir") ?? resolve(root, "public"));
mkdirSync(outDir, { recursive: true });
const machineFiles = () => readdirSync(outDir).filter((f) => /^data-.+\.json$/.test(f)).sort();

if (!args.includes("--merge-only")) {
  try {
    const name = pickMachineName({ explicit: flag("--name"), files: machineFiles() });
    const path = resolve(outDir, machineFile(name));
    const fresh = buildActivities(
      collectDaily({ since: flag("--since"), until: flag("--until"), log: console.log }),
    );
    const days = keepHighest(readJson(path, []), fresh);
    writeFileSync(path, JSON.stringify(days, null, 2));
    console.log(`Generated ${path} (${days.length} days)`);
  } catch (err) {
    console.error(`\nError: ${err.message}`);
    process.exit(1);
  }
}

const files = machineFiles();
console.log(`Merging ${files.length} file(s): ${files.join(", ")}`);
const merged = mergeMachines(files.map((f) => JSON.parse(readFileSync(resolve(outDir, f), "utf-8"))));
const outPath = resolve(outDir, "data.json");
writeFileSync(outPath, JSON.stringify(merged, null, 2));
console.log(`Merged into ${outPath} (${merged.length} days)`);
