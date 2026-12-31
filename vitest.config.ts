import { defineConfig } from "vitest/config";

// Without this file vitest loads vite.config.ts, whose dev plugin starts the SVG
// server: that fails on Windows and keeps the test run from exiting.
export default defineConfig({ test: { include: ["tests/**/*.test.{ts,mjs}"] } });
