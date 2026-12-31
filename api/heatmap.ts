import type { VercelRequest, VercelResponse } from "@vercel/node";
// Node needs the file extension here. Without it the deployed function does not find the file.
import { renderHeatmap } from "../src/lib/heatmap.mjs";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Content-Type", "image/svg+xml");
  let days;
  try {
    const proto = req.headers["x-forwarded-proto"] || "https";
    const resp = await fetch(`${proto}://${req.headers.host}/data.json`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    days = await resp.json();
  } catch {
    res.status(500).send(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="40"><text x="10" y="25" fill="red">data.json not found</text></svg>`);
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
  res.status(200).send(renderHeatmap(days, req.query));
}
