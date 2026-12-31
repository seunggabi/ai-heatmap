import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderHeatmap } from "../src/lib/heatmap.mjs";
import { readJson } from "./config.mjs";

/** Draw public/data.json of the heatmap repo in `dir` with its public/heatmap.config.json. */
export function generateSvg({ dir = process.cwd(), log = console.log } = {}) {
  const file = (name) => resolve(dir, "public", name);
  if (!existsSync(file("data.json"))) {
    log(`No data.json found at ${file("data.json")}, skipping SVG generation.`);
    return;
  }
  writeFileSync(file("heatmap.svg"), renderHeatmap(readJson(file("data.json")), readJson(file("heatmap.config.json"), {})));
  log(`Generated ${file("heatmap.svg")}`);
}
