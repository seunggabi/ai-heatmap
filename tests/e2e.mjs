// End to end with a real Claude Code, ccusage and gh: `node tests/e2e.mjs`.
// It installs the hook into a temporary config folder, ends a session, and checks
// what the detached worker could do. It only reads from GitHub, it never pushes.
import assert from "node:assert/strict";
import { execSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import os from "node:os";

const dir = mkdtempSync(join(os.tmpdir(), "ai heatmap e2e "));
const claude = join(dir, "claude config");
const home = join(dir, "home");
process.env.CLAUDE_CONFIG_DIR = claude;
process.env.AI_HEATMAP_HOME = home;
process.env.CODEX_HOME = join(dir, "codex"); // never the real one

const { install, status, uninstall } = await import("../bin/hook.mjs");
const { anonymousName } = await import("../scripts/machine-name.mjs");

const byHostname = createHash("sha256").update(`ai-heatmap:${os.hostname()}`).digest("hex").slice(0, 8);
assert.notEqual(anonymousName(), `pc-${byHostname}`, "the machine id could not be read on this system");

// The one-line setup on a computer without gh, and on one without a login.
const setup = (env) => {
  const { GH_TOKEN, GITHUB_TOKEN, ...rest } = process.env;
  const cli = resolve(import.meta.dirname, "../bin/cli.mjs");
  const result = spawnSync(process.execPath, [cli, "hook", "install", "--repo", "o/r"], {
    env: { ...rest, ...env }, input: "", encoding: "utf-8",
  });
  console.log(result.stderr);
  assert.equal(result.status, 1);
  assert.ok(!existsSync(join(claude, "settings.json")), "settings changed without a login");
  return result.stderr;
};
const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === "PATH");
const installGh = { darwin: "brew install gh", win32: "winget install --id GitHub.cli", linux: "sudo apt install gh" };
assert.ok(setup({ [pathKey]: dirname(process.execPath) }).includes(installGh[process.platform]));
assert.match(setup({ GH_CONFIG_DIR: join(dir, "no login") }), /Run `gh auth login`/);

const settings = { hooks: { SessionEnd: [{ hooks: [{ type: "command", command: "echo mine" }] }] } };
mkdirSync(join(claude, "projects", "demo"), { recursive: true });
writeFileSync(join(claude, "settings.json"), JSON.stringify(settings));
writeFileSync(
  join(claude, "projects", "demo", "one.jsonl"),
  JSON.stringify({
    timestamp: new Date().toISOString(), type: "assistant", sessionId: "s", requestId: "r", version: "2.1.0",
    message: { id: "m", model: "claude-sonnet-4-5", usage: { input_tokens: 1000, output_tokens: 2000 } },
  }) + "\n",
);

const repo = "seunggabi/seunggabi-ai-heatmap";
install({ repo, gh: { resolveRepo: (r) => r, ensureLogin: () => {}, assertCanPush: () => {}, ensurePages: () => ({}) }, send: () => ({ machine: "pc-e2e" }) });
const config = join(home, "config.json");
writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, "utf-8")), settleSeconds: 1, intervalMinutes: 0 }));

// Same worker, but it reports what it read instead of pushing it.
const out = join(dir, "result.json");
writeFileSync(
  join(home, "app", "scripts", "upload.mjs"),
  `import { writeFileSync } from "node:fs";
   import { collectDaily } from "./ccusage-daily.mjs";
   import { listPublic, readBlob } from "./github.mjs";
   export function upload({ repo, log }) {
     const files = listPublic(repo);
     const days = JSON.parse(readBlob(repo, files.get("data.json")));
     writeFileSync(${JSON.stringify(out)}, JSON.stringify({ daily: collectDaily({ log }), days: days.length }));
   }`,
);

// Without a login Claude Code only prints an error, but the session still ends.
const started = Date.now();
try {
  execSync("claude -p hi", { cwd: dir, stdio: ["ignore", "inherit", "inherit"], timeout: 60_000 });
} catch (err) {
  console.log(`claude exited with ${err.status}`);
}
console.log(`claude took ${Date.now() - started} ms`);
assert.ok(!existsSync(out), "Claude Code waited for the upload");

const log = join(home, "session-end.log");
for (let i = 0; i < 240 && (!existsSync(out) || existsSync(join(home, "worker.lock"))); i++) await new Promise((r) => setTimeout(r, 500));
if (existsSync(log)) console.log(readFileSync(log, "utf-8"));
status();
assert.ok(existsSync(out), "the worker did not finish after Claude Code exited");
const result = JSON.parse(readFileSync(out, "utf-8"));
assert.ok(result.daily[0].totalCost > 0);
assert.ok(result.days >= 365);

uninstall();
assert.deepEqual(JSON.parse(readFileSync(join(claude, "settings.json"), "utf-8")), settings);
console.log("e2e passed");
