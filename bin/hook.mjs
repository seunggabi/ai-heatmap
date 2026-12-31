import {
  chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync,
} from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { homeDir, readConfig, readJson, writeAtomic, writeConfig } from "../scripts/config.mjs";
import { createRepo } from "../scripts/create-repo.mjs";
import * as github from "../scripts/github.mjs";
import { machineFile } from "../scripts/machine-name.mjs";
import { upload } from "../scripts/upload.mjs";
import { paths } from "./session-end.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const settingsPath = () =>
  join(process.env.CLAUDE_CONFIG_DIR || join(os.homedir(), ".claude"), "settings.json");

const codexDir = () => process.env.CODEX_HOME || join(os.homedir(), ".codex");
export const codexHooksPath = () => join(codexDir(), "hooks.json");

const isOurs = (hook) =>
  hook?.type === "command" &&
  [hook.command, ...(hook.args ?? [])].some((part) => /[\\/]app[\\/]bin[\\/]session-end\.mjs["']*$/.test(part));

export function findHook(settings) {
  const groups = settings?.hooks?.SessionEnd;
  return Array.isArray(groups) ? groups.flatMap((g) => g?.hooks ?? []).find(isOurs) : undefined;
}

export function withoutHook(settings) {
  if (!findHook(settings)) return settings;
  const { SessionEnd, ...events } = settings.hooks;
  const groups = SessionEnd.flatMap((group) => {
    if (!group?.hooks?.some(isOurs)) return [group];
    const hooks = group.hooks.filter((h) => !isOurs(h));
    return hooks.length ? [{ ...group, hooks }] : [];
  });
  const hooks = groups.length ? { ...settings.hooks, SessionEnd: groups } : events;
  const { hooks: _, ...rest } = settings;
  return Object.keys(hooks).length ? { ...settings, hooks } : rest;
}

export function withHook(settings, hook) {
  const groups = settings.hooks?.SessionEnd ?? [];
  if (!Array.isArray(groups)) throw new Error("hooks.SessionEnd in the settings file is not a list");
  // Replace it in place: Codex remembers which hooks are trusted by their position.
  const SessionEnd = findHook(settings)
    ? groups.map((g) => (g?.hooks?.some(isOurs) ? { ...g, hooks: g.hooks.map((h) => (isOurs(h) ? hook : h)) } : g))
    : [...groups, { hooks: [hook] }];
  return { ...settings, hooks: { ...settings.hooks, SessionEnd } };
}

/** Change the settings file through `edit`, with a backup of the version before. */
export function editSettings(edit, path = settingsPath()) {
  const exists = existsSync(path);
  const file = exists ? realpathSync(path) : path; // keep a symlink to dotfiles a symlink
  let before;
  try {
    before = readJson(file, {});
  } catch (err) {
    throw new Error(`${path} is not valid JSON, so it was left alone: ${err.message}`);
  }
  if (typeof before !== "object" || before === null || Array.isArray(before)) {
    throw new Error(`${path} is not a JSON object, so it was left alone`);
  }
  const after = edit(before);
  if (JSON.stringify(after) === JSON.stringify(before)) return { changed: false };

  let backup;
  let mode;
  if (exists) {
    mode = statSync(file).mode & 0o777;
    backup = `${file}.ai-heatmap-${new Date().toISOString().replace(/\D/g, "").slice(0, 17)}.bak`;
    copyFileSync(file, backup);
    chmodSync(backup, mode);
  }
  writeAtomic(file, JSON.stringify(after, null, 2) + "\n", mode);
  return { changed: true, backup };
}

/**
 * The node to put in the hook. process.execPath has symlinks resolved, and
 * Homebrew deletes that versioned folder on upgrade, so prefer the PATH entry
 * that leads to the same binary. fnm's PATH entry only lives as long as the shell.
 */
export function stableNode(path = process.env.PATH ?? "", execPath = process.execPath) {
  const exe = process.platform === "win32" ? "node.exe" : "node";
  for (const dir of path.split(delimiter)) {
    if (!dir || /fnm_multishells|node_modules/.test(dir)) continue;
    const candidate = join(dir, exe);
    try {
      if (realpathSync(candidate) === realpathSync(execPath)) return candidate;
    } catch {}
  }
  return /fnm_multishells/.test(execPath) ? realpathSync(execPath) : execPath;
}

/**
 * Codex takes one command line instead of `args`, and gives SessionEnd at most 3 seconds.
 * On Windows the line can reach cmd or PowerShell, and only an unquoted program works in both,
 * so node, often in "Program Files", starts through PowerShell. A bare `node` is not safe: hooks
 * run in the project folder, and cmd would run a node.exe from there first.
 * Codex asks for approval again when this text changes, so keep it stable.
 */
export function codexHook(node, script, platform = process.platform) {
  const windows = platform === "win32";
  const quote = (text) => `'${text.replaceAll("'", windows ? "''" : `'\\''`)}'`;
  const line = `${quote(node)} ${quote(script)}`;
  const powershell = `${process.env.SystemRoot || "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
  const command = windows ? `${powershell} -NoProfile -NonInteractive -Command "& ${line}"` : line;
  return { type: "command", command, timeout: 3 };
}

// The hook runs from a copy, because the npx cache can be cleared at any time.
function copyApp(app) {
  rmSync(app, { recursive: true, force: true });
  for (const dir of ["bin", "scripts"]) {
    mkdirSync(join(app, dir), { recursive: true });
    for (const file of readdirSync(join(root, dir)).filter((f) => f.endsWith(".mjs"))) {
      copyFileSync(join(root, dir, file), join(app, dir, file));
    }
  }
  copyFileSync(join(root, "package.json"), join(app, "package.json"));
}

export function install({ repo: repoArg, name, log = console.log, gh = github, send = upload, create = createRepo }) {
  const home = homeDir();
  const previous = readConfig(home);
  const codex = existsSync(codexDir());
  const claude = existsSync(dirname(settingsPath())) || !codex;
  // Find a broken settings file now, not after one of the two is already changed.
  for (const path of [claude && settingsPath(), codex && codexHooksPath()].filter(Boolean)) {
    editSettings((settings) => (withHook(settings, {}), settings), path);
  }

  gh.ensureLogin({ log });
  const repo = gh.resolveRepo(repoArg ?? previous.repo);
  // The first computer creates the repo. A full owner/name must already exist:
  // a typo in it should not become a new public repo.
  const mayCreate = repoArg ? !repoArg.includes("/") : !previous.repo || previous.repo === gh.resolveRepo();
  const created = mayCreate && gh.isMissingOrEmpty(repo);
  if (created) create(repo, { log, gh });
  gh.assertCanPush(repo);
  const page = gh.ensurePages(repo, { log });

  // Upload once before touching any setting, so every problem shows up here
  // and not later in the background.
  const { pending, state } = paths(home);
  const done = existsSync(pending) ? readFileSync(pending, "utf-8") : "";
  const { machine } = send({ repo, name: name ?? previous.name, log });
  writeAtomic(state, JSON.stringify({ done, uploadedAt: Date.now() }));
  if (page.enabled && !created) {
    try {
      gh.startDeploy(repo);
    } catch (err) {
      log(`The page appears after the next upload, because its deploy could not be started: ${err.message}`);
    }
  }

  const app = join(home, "app");
  copyApp(app);
  const path = (process.env.PATH ?? "")
    .split(delimiter)
    .filter((dir) => dir && !/fnm_multishells|node_modules/.test(dir))
    .join(delimiter);
  writeConfig({ ...previous, repo, name: machine, path }, home);

  const node = stableNode();
  const script = join(app, "bin", "session-end.mjs");
  const add = (label, path, hook) => {
    const { backup } = editSettings((settings) => withHook(settings, hook), path);
    log(`${label} hook installed in ${path}`);
    if (backup) log(`Backup of the previous settings: ${backup}`);
  };
  log("");
  if (claude) add("Claude Code", settingsPath(), { type: "command", command: node, args: [script], timeout: 10 });
  if (codex) {
    add("Codex", codexHooksPath(), codexHook(node, script));
    log("One step is left for Codex: open it, type /hooks and trust this hook. Codex skips it until then.");
  }
  const agents = [claude && "Claude Code", codex && "Codex"].filter(Boolean).join(" and ");
  log(`\nThis computer uploads to ${repo} as public/${machineFile(machine)} after each ${agents} session.`);
  if (page.url) log(`Your heatmap${created || page.enabled ? ", ready in a few minutes" : ""}: ${page.url}`);
  if (created) log("On your other computers, run the same command.");
  log(`Turn it off with: ${github.NPX} hook uninstall`);
  return { repo, created, page };
}

export function uninstall({ log = console.log } = {}) {
  const files = [settingsPath(), codexHooksPath()].filter((path) => existsSync(path));
  for (const path of files) editSettings((settings) => settings, path); // stop before any change if one is broken
  const results = files
    .map((path) => ({ path, ...editSettings(withoutHook, path) }))
    .filter(({ changed }) => changed);
  rmSync(join(homeDir(), "app"), { recursive: true, force: true });
  if (!results.length) log("The hook was not installed.");
  for (const { path, backup } of results) {
    log(`Hook removed from ${path}`);
    log(`Backup of the previous settings: ${backup}`);
  }
}

export function status({ log = console.log } = {}) {
  const home = homeDir();
  const settings = readJson(settingsPath(), {});
  const config = readConfig(home);
  const state = readJson(paths(home).state, {});
  const hook = findHook(settings);
  const time = (ms) => (ms ? new Date(ms).toLocaleString() : "never");

  log(`Claude Code:    ${hook ? "installed" : "not installed"} (${settingsPath()})`);
  if (hook && ![hook.command, ...(hook.args ?? [])].every((p) => existsSync(p))) {
    log("                a file it needs is missing, run `hook install` again");
  }
  if (settings.disableAllHooks) log("                but `disableAllHooks` is on, so it does not run");
  let codex;
  try {
    codex = findHook(readJson(codexHooksPath(), {})) ? "installed, runs once trusted with /hooks in Codex" : "not installed";
  } catch (err) {
    codex = `unknown, the file is not valid JSON: ${err.message}`;
  }
  log(`Codex:          ${codex} (${codexHooksPath()})`);
  if (!config.repo) return;
  log(`Uploads to:     ${config.repo} as public/${machineFile(config.name)}`);
  log(`Last upload:    ${time(state.uploadedAt)}`);
  if (state.error) log(`Last failure:   ${time(state.failedAt)}: ${state.error}`);
  const pending = paths(home).pending;
  const waiting = existsSync(pending) && readFileSync(pending, "utf-8") !== (state.done ?? "");
  log(`Waiting:        ${waiting ? "yes, a session ended after the last upload" : "nothing"}`);
  log(`Log:            ${paths(home).log}`);
}
