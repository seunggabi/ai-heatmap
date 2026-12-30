#!/usr/bin/env node
// Runs from the Claude Code SessionEnd hook. Without arguments it only leaves a
// note and starts a detached worker, so Claude Code never waits for the upload.
import { spawn } from "node:child_process";
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync,
  writeFileSync,
} from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homeDir, readConfig, readJson, writeAtomic } from "../scripts/config.mjs";

const self = fileURLToPath(import.meta.url);
const LOCK_STALE_MS = 30 * 60_000;
const LOG_LIMIT = 200_000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const read = (path) => (existsSync(path) ? readFileSync(path, "utf-8") : "");

export function paths(home = homeDir()) {
  return {
    pending: join(home, "pending"), // time of the latest session end
    state: join(home, "state.json"), // what the worker last did
    lock: join(home, "worker.lock"),
    log: join(home, "session-end.log"),
  };
}

export function launch(home = homeDir()) {
  mkdirSync(home, { recursive: true });
  writeFileSync(paths(home).pending, String(Date.now()));
  // `cwd` is ours: npx and ccusage look for local config in the current folder.
  spawn(process.execPath, [self, "--worker"], {
    cwd: home, detached: true, stdio: "ignore", windowsHide: true,
  }).unref();
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

function acquireLock(lock) {
  for (let i = 0; i < 2; i++) {
    try {
      writeFileSync(lock, String(process.pid), { flag: "wx" });
      return true;
    } catch (err) {
      // Windows answers EPERM or EBUSY while another worker is deleting the lock.
      // That worker checks `pending` again after it lets go.
      if (["EPERM", "EBUSY"].includes(err.code)) return false;
      if (err.code !== "EEXIST") throw err;
    }
    let age;
    try {
      age = Date.now() - statSync(lock).mtimeMs;
    } catch {
      continue; // released just now
    }
    const pid = Number(read(lock));
    // A lock without a pid is being written right now, unless it is old.
    if (age < LOCK_STALE_MS && (!pid || isAlive(pid))) return false;
    rmSync(lock, { force: true });
  }
  return false;
}

function releaseLock(lock) {
  if (read(lock) === String(process.pid)) rmSync(lock, { force: true });
}

/**
 * Upload until no session end is waiting. One worker runs at a time: session
 * ends that arrive meanwhile only move `pending`, and this worker picks them up.
 * After a failure `pending` stays ahead of `state.done`, so the next session end
 * tries again, and ccusage then reports the missed days too.
 */
export async function runWorker({ home = homeDir(), upload } = {}) {
  const file = paths(home);
  const config = readConfig(home);
  const settleMs = (config.settleSeconds ?? 20) * 1000;
  const intervalMs = (config.intervalMinutes ?? 10) * 60_000;
  const log = (line) => appendFileSync(file.log, `${new Date().toISOString()} ${line}\n`);
  const state = () => {
    try {
      return readJson(file.state, {});
    } catch {
      return {}; // unreadable state only means one extra upload
    }
  };
  const waiting = () => read(file.pending) !== (state().done ?? "");

  while (waiting()) {
    if (!acquireLock(file.lock)) return;
    try {
      if (existsSync(file.log) && statSync(file.log).size > LOG_LIMIT) renameSync(file.log, `${file.log}.old`);
      while (waiting()) {
        // Let a burst of session ends, and the last transcript lines, settle.
        for (;;) {
          const now = Date.now();
          const settled = Number(read(file.pending)) + settleMs;
          const allowed = Math.min((state().uploadedAt ?? 0) + intervalMs, now + intervalMs);
          const wait = Math.min(Math.max(settled, allowed) - now, settleMs + intervalMs);
          if (wait <= 0) break;
          await sleep(wait);
        }
        const done = read(file.pending);
        await upload({ repo: config.repo, name: config.name, log });
        writeAtomic(file.state, JSON.stringify({ done, uploadedAt: Date.now() }));
      }
    } catch (err) {
      log(`Upload failed, the next session end will retry: ${err.message}`);
      writeAtomic(file.state, JSON.stringify({ ...state(), error: err.message, failedAt: Date.now() }));
      return;
    } finally {
      releaseLock(file.lock);
    }
  }
}

// Compare real paths: the home folder can itself be a symlink.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(self)) {
  if (process.argv[2] === "--worker") {
    // Claude Code opened from the Dock or a desktop app has a short PATH without
    // gh or npx, so add the one that `hook install` saw.
    const { path } = readConfig();
    process.env.PATH = [dirname(process.execPath), process.env.PATH, path].filter(Boolean).join(delimiter);
    const { upload } = await import("../scripts/upload.mjs");
    await runWorker({ upload });
  } else {
    // A failed upload must never show up as an error in Claude Code.
    try {
      launch();
    } catch {}
    // Take the hook input off the pipe; nothing in it is needed.
    const exit = () => process.exit(0);
    process.stdin.on("end", exit).on("error", exit).resume();
    setTimeout(exit, 300);
  }
}
