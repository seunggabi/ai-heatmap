import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { delimiter, join, resolve } from "node:path";
import os from "node:os";
import { editSettings, findHook, stableNode, withHook, withoutHook } from "../bin/hook.mjs";

const repo = resolve(import.meta.dirname, "..");
const hook = { type: "command", command: "node", args: ["/home/me/.ai-heatmap/app/bin/session-end.mjs"], timeout: 10 };
const theirs = {
  model: "opus",
  hooks: {
    SessionEnd: [{ matcher: "clear", hooks: [{ type: "command", command: "say bye" }] }],
    Stop: [{ hooks: [{ type: "command", command: "beep" }] }],
  },
};

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(os.tmpdir(), "ai heatmap ")); // a space, as in many Windows user names
});
// The worker runs in `home` and may still be exiting after it lets go of the lock. Windows cannot remove the
// current folder of a running process, and rmSync gave up on that folder in CI despite maxRetries.
afterEach(() => waitFor(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
    return true;
  } catch (err) {
    if (!["EBUSY", "EPERM", "ENOTEMPTY"].includes(err.code)) throw err;
    return false;
  }
}), 20_000);

const waitFor = async (check, ms = 15_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 50));
  }
};
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

describe("settings", () => {
  it("adds the hook next to other hooks and removes only itself", () => {
    const on = withHook(theirs, hook);
    expect(on.hooks.SessionEnd).toEqual([theirs.hooks.SessionEnd[0], { hooks: [hook] }]);
    expect(on.hooks.Stop).toEqual(theirs.hooks.Stop);
    expect(withHook(on, hook)).toEqual(on);
    expect(withoutHook(on)).toEqual(theirs);
    expect(withoutHook(withHook({}, hook))).toEqual({});
  });

  it("recognizes Windows paths and keeps a hook that shares its group", () => {
    const windows = { ...hook, args: ["C:\\Users\\me\\.ai-heatmap\\app\\bin\\session-end.mjs"] };
    const other = { type: "command", command: "x" };
    const mixed = { hooks: { SessionEnd: [{ hooks: [other, windows] }] } };
    expect(findHook(mixed)).toBe(windows);
    expect(withoutHook(mixed)).toEqual({ hooks: { SessionEnd: [{ hooks: [other] }] } });
  });

  it("backs up the file, and writes nothing when nothing changes", () => {
    const path = join(dir, "settings.json");
    const text = JSON.stringify(theirs);
    writeFileSync(path, text);
    const { backup } = editSettings((s) => withHook(s, hook), path);
    expect(readFileSync(backup, "utf-8")).toBe(text);
    expect(findHook(JSON.parse(readFileSync(path, "utf-8")))).toEqual(hook);
    expect(editSettings((s) => withHook(s, hook), path)).toEqual({ changed: false });
    expect(readdirSync(dir)).toHaveLength(2);
  });

  it("creates a missing file and leaves a broken one alone", () => {
    const path = join(dir, "new", "settings.json");
    editSettings((s) => withHook(s, hook), path);
    expect(findHook(JSON.parse(readFileSync(path, "utf-8")))).toEqual(hook);
    writeFileSync(path, "{ broken");
    expect(() => editSettings((s) => withHook(s, hook), path)).toThrow(/not valid JSON/);
    expect(readFileSync(path, "utf-8")).toBe("{ broken");
  });

  it.skipIf(process.platform === "win32")("writes through a symlink", () => {
    writeFileSync(join(dir, "dotfile.json"), "{}");
    const link = join(dir, "settings.json");
    symlinkSync(join(dir, "dotfile.json"), link);
    editSettings((s) => withHook(s, hook), link);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(findHook(JSON.parse(readFileSync(join(dir, "dotfile.json"), "utf-8")))).toEqual(hook);
  });
});

describe("stableNode", () => {
  it("falls back to the running node", () => {
    expect(stableNode(["", dir].join(delimiter))).toBe(process.execPath);
  });

  it.skipIf(process.platform === "win32")("prefers a stable link to the running node", () => {
    symlinkSync(process.execPath, join(dir, "node"));
    expect(stableNode(dir)).toBe(join(dir, "node"));
  });
});

// The real launcher and worker processes, with only the upload itself replaced.
describe("session end", () => {
  let home;
  let app;
  let uploads;

  const run = () => {
    const started = Date.now();
    const result = spawnSync(process.execPath, [join(app, "bin", "session-end.mjs")], {
      input: JSON.stringify({ hook_event_name: "SessionEnd", reason: "other" }),
      env: { ...process.env, AI_HEATMAP_HOME: home },
      encoding: "utf-8",
    });
    return { ...result, ms: Date.now() - started };
  };
  const count = () => (existsSync(uploads) ? readFileSync(uploads, "utf-8").length : 0);
  const idle = () => existsSync(join(home, "state.json")) && !existsSync(join(home, "worker.lock"));
  const stubUpload = (body) => writeFileSync(join(app, "scripts", "upload.mjs"), body);

  beforeEach(() => {
    home = join(dir, "home");
    app = join(home, "app");
    uploads = join(dir, "uploads");
    mkdirSync(app, { recursive: true });
    for (const part of ["bin", "scripts", "package.json"]) cpSync(join(repo, part), join(app, part), { recursive: true });
    writeFileSync(join(home, "config.json"), JSON.stringify({ repo: "o/r", name: "pc", settleSeconds: 0.5, intervalMinutes: 0 }));
    // One upload takes two seconds, far longer than the hook may.
    stubUpload(`import { appendFileSync } from "node:fs";
      export function upload() {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
        appendFileSync(${JSON.stringify(uploads)}, "x");
      }`);
  });

  it("returns before the upload finishes and prints nothing", async () => {
    const { status, stdout, stderr, ms } = run();
    expect({ status, stdout, stderr }).toEqual({ status: 0, stdout: "", stderr: "" });
    expect(count()).toBe(0);
    expect(ms).toBeLessThan(2000);
    await waitFor(() => count() === 1 && idle());
  }, 30_000);

  it("uploads once for a burst of session ends", async () => {
    for (let i = 0; i < 4; i++) run();
    await waitFor(() => count() >= 1 && idle());
    await settle(1500);
    // A slow machine can start uploading before the burst is over; that is one more, not four.
    expect(count()).toBeLessThanOrEqual(2);
    expect(JSON.parse(readFileSync(join(home, "state.json"), "utf-8")).done).toBe(readFileSync(join(home, "pending"), "utf-8"));
  }, 30_000);

  it("uploads again for a session that ends during an upload", async () => {
    run();
    await settle(1500);
    run();
    await waitFor(() => count() === 2 && idle());
  }, 30_000);

  it("stays silent on failure and catches up at the next session end", async () => {
    const working = readFileSync(join(app, "scripts", "upload.mjs"), "utf-8");
    stubUpload(`export function upload() { throw new Error("offline"); }`);
    expect(run()).toMatchObject({ status: 0, stdout: "", stderr: "" });
    await waitFor(idle);
    const failed = JSON.parse(readFileSync(join(home, "state.json"), "utf-8"));
    expect(failed.error).toBe("offline");
    expect(failed.done).toBeUndefined();
    expect(readFileSync(join(home, "session-end.log"), "utf-8")).toContain("offline");

    stubUpload(working);
    run();
    await waitFor(() => count() === 1 && idle());
    expect(JSON.parse(readFileSync(join(home, "state.json"), "utf-8")).error).toBeUndefined();
  }, 30_000);

  it("takes over the lock of a worker that was killed", async () => {
    writeFileSync(join(home, "worker.lock"), "999999999");
    run();
    await waitFor(() => count() === 1 && idle());
  }, 30_000);

  it("does not fail Claude Code when its folder cannot be written", () => {
    const file = join(dir, "not-a-folder");
    writeFileSync(file, "");
    const result = spawnSync(process.execPath, [join(app, "bin", "session-end.mjs")], {
      input: "{}", env: { ...process.env, AI_HEATMAP_HOME: join(file, "x") }, encoding: "utf-8",
    });
    expect(result).toMatchObject({ status: 0, stdout: "", stderr: "" });
  });
});
