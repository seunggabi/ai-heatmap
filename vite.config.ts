import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { renderHeatmap } from "./src/lib/heatmap.mjs";

export default defineConfig({
  plugins: [
    react(),
    {
      // The same address as the Vercel function in api/heatmap.ts.
      name: "svg-api-dev",
      configureServer(server) {
        server.middlewares.use("/api/heatmap", (req, res, next) => {
          try {
            const days = JSON.parse(readFileSync(new URL("./public/data.json", import.meta.url), "utf-8"));
            const { searchParams } = new URL(req.url ?? "/", "http://localhost");
            res.setHeader("Content-Type", "image/svg+xml");
            res.end(renderHeatmap(days, Object.fromEntries(searchParams)));
          } catch (err) {
            next(err);
          }
        });
      },
    },
  ],
  base: "./",
});
