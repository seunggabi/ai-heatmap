// Draws the example images of the README with made-up data: `node docs/examples.mjs`.
import { writeFileSync } from "node:fs";
import { renderHeatmap } from "../src/lib/heatmap.mjs";

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const days = Array.from({ length: 365 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 0, 1 + i));
  const weekend = date.getUTCDay() % 6 === 0;
  const busy = random() < (weekend ? 0.35 : 0.85);
  const count = busy ? random() * (weekend ? 12 : 20) * (0.4 + i / 365) : 0;
  return { date: date.toISOString().slice(0, 10), count, level: Math.min(4, Math.ceil(count / 6)) };
});

const small = { stats: false, weekday: false };
const examples = {
  light: small,
  dark: { ...small, colorScheme: "dark" },
  blue: { ...small, theme: "blue" },
  orange: { ...small, theme: "orange" },
  pink: { ...small, theme: "pink" },
  round: { ...small, theme: "blue", blockRadius: 8 },
  "90-days": { ...small, days: 90 },
  stats: { colorScheme: "dark", weekday: false },
  full: { colorScheme: "dark" },
};
for (const [name, options] of Object.entries(examples)) {
  writeFileSync(new URL(`examples/${name}.svg`, import.meta.url), renderHeatmap(days, options));
}
