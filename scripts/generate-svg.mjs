import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderHeatmap } from "../src/lib/heatmap.mjs";
import { readJson } from "./config.mjs";

/**
 * Draw public/data.json of the heatmap repo in `dir` with its public/heatmap.config.json,
 * and the two small images of the last year that a GitHub profile shows.
 */
export function generateSvg({ dir = process.cwd(), log = console.log } = {}) {
  const file = (name) => resolve(dir, "public", name);
  if (!existsSync(file("data.json"))) {
    log(`No data.json found at ${file("data.json")}, skipping SVG generation.`);
    return;
  }
  const days = readJson(file("data.json"));
  const config = readJson(file("heatmap.config.json"), {});
  const profile = { theme: config.theme, days: 365, stats: false, weekday: false };
  const images = {
    "heatmap.svg": config,
    "profile-light.svg": { ...profile, colorScheme: "light" },
    "profile-dark.svg": { ...profile, colorScheme: "dark" },
  };
  for (const [name, options] of Object.entries(images)) {
    writeFileSync(file(name), renderHeatmap(days, options));
    log(`Generated ${file(name)}`);
  }
}
