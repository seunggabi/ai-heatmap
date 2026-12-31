import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import os from "node:os";

// Everything the session-end upload needs on this computer. No token is ever
// stored here: GitHub access always goes through the `gh` login.
export function homeDir() {
  return process.env.AI_HEATMAP_HOME || join(os.homedir(), ".ai-heatmap");
}

export function readJson(path, fallback) {
  let text;
  try {
    text = readFileSync(path, "utf-8");
  } catch (err) {
    if (err.code === "ENOENT") return fallback;
    throw err;
  }
  return JSON.parse(text.replace(/^\uFEFF/, ""));
}

// Write to a sibling file and rename, so a crash never leaves half a file.
export function writeAtomic(path, text, mode) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text, mode === undefined ? undefined : { mode });
  for (let attempt = 1; ; attempt++) {
    try {
      return renameSync(tmp, path);
    } catch (err) {
      // Windows refuses to replace a file while another program has it open.
      if (attempt === 5 || !["EPERM", "EACCES", "EBUSY"].includes(err.code)) {
        rmSync(tmp, { force: true });
        throw err;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * attempt);
    }
  }
}

export const configPath = (home = homeDir()) => join(home, "config.json");
export const readConfig = (home = homeDir()) => readJson(configPath(home), {});
export const writeConfig = (config, home = homeDir()) =>
  writeAtomic(configPath(home), JSON.stringify(config, null, 2) + "\n");
