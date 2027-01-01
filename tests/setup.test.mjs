import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import os from "node:os";
import { codexHook, findHook, install, status, uninstall, withHook } from "../bin/hook.mjs";
import { commitTemplate, writeTemplate } from "../scripts/create-repo.mjs";
import { ensurePages, ensureWorkflowScope } from "../scripts/github.mjs";

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(os.tmpdir(), "ai heatmap "));
  vi.stubEnv("AI_HEATMAP_HOME", join(dir, "home"));
  vi.stubEnv("CLAUDE_CONFIG_DIR", join(dir, "claude"));
  vi.stubEnv("CODEX_HOME", join(dir, "codex"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

const json = (...path) => JSON.parse(readFileSync(join(dir, ...path), "utf-8"));

describe("hook install", () => {
  let exists;
  let create;
  let page;
  const deploy = vi.fn();
  const lines = [];
  const run = (options) =>
    install({
      log: (line) => lines.push(line),
      gh: {
        ensureLogin: () => {},
        resolveRepo: (r) => (r?.includes("/") ? r : `me/${r || "me-ai-heatmap"}`),
        isMissingOrEmpty: () => !exists,
        assertCanPush: () => {
          if (!exists) throw new Error("does not exist");
        },
        ensurePages: () => page,
        startDeploy: deploy,
      },
      create,
      send: () => ({ machine: "pc-1" }),
      ...options,
    });
  beforeEach(() => {
    exists = false;
    lines.length = 0;
    page = { url: "https://me.github.io/me-ai-heatmap/", enabled: false };
    deploy.mockClear();
    create = vi.fn(() => (exists = true));
  });

  it("creates the repo on the first computer only", () => {
    run();
    expect(create.mock.calls[0][0]).toBe("me/me-ai-heatmap");
    expect(lines.join("\n")).toContain("https://me.github.io/me-ai-heatmap/");
    run();
    expect(create).toHaveBeenCalledOnce();
  });

  it("does not create a repo from a full name", () => {
    expect(() => run({ repo: "me/typo" })).toThrow(/does not exist/);
    expect(create).not.toHaveBeenCalled();
    expect(existsSync(join(dir, "claude", "settings.json"))).toBe(false);
  });

  it("creates the default repo again after it was deleted, but no other one", () => {
    run();
    exists = false;
    run();
    expect(create).toHaveBeenCalledTimes(2);
    run({ repo: "me/other" });
    exists = false;
    expect(() => run()).toThrow(/does not exist/);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("deploys when an earlier attempt had not turned the page on", () => {
    exists = true;
    page.enabled = true;
    run();
    expect(deploy).toHaveBeenCalledOnce();
    page = { enabled: false };
    lines.length = 0;
    run();
    expect(lines.join("\n")).not.toContain("Your heatmap");
  });

  it("changes nothing when one of the settings files is broken", () => {
    mkdirSync(join(dir, "claude"));
    mkdirSync(join(dir, "codex"));
    writeFileSync(join(dir, "codex", "hooks.json"), "{ broken");
    expect(() => run()).toThrow(/not valid JSON/);
    expect(create).not.toHaveBeenCalled();
    expect(existsSync(join(dir, "claude", "settings.json"))).toBe(false);
    expect(() => status({ log: () => {} })).not.toThrow();
  });

  it("keeps the position of the hook", () => {
    const [ours, other] = [codexHook("node", "/x/app/bin/session-end.mjs", "linux"), { type: "command", command: "other" }];
    const settings = { hooks: { SessionEnd: [{ hooks: [ours] }, { hooks: [other] }] } };
    const next = { ...ours, timeout: 2 };
    expect(withHook(settings, next).hooks.SessionEnd).toEqual([{ hooks: [next] }, { hooks: [other] }]);
  });

  it("hooks into both agents, keeps the Codex text stable, and removes both", () => {
    mkdirSync(join(dir, "claude"));
    mkdirSync(join(dir, "codex"));
    run();
    expect(findHook(json("claude", "settings.json")).args).toHaveLength(1);
    const first = readFileSync(join(dir, "codex", "hooks.json"), "utf-8");
    expect(findHook(JSON.parse(first))).toMatchObject({ timeout: 3 });
    run();
    expect(readFileSync(join(dir, "codex", "hooks.json"), "utf-8")).toBe(first);
    uninstall({ log: () => {} });
    expect(json("claude", "settings.json")).toEqual({});
    expect(json("codex", "hooks.json")).toEqual({});
  });

  it("removes nothing when one of the settings files is broken", () => {
    mkdirSync(join(dir, "claude"));
    mkdirSync(join(dir, "codex"));
    run();
    writeFileSync(join(dir, "codex", "hooks.json"), "{ broken");
    expect(() => uninstall({ log: () => {} })).toThrow(/not valid JSON/);
    expect(findHook(json("claude", "settings.json"))).toBeDefined();
  });

  it("only touches the agents that are there", () => {
    mkdirSync(join(dir, "codex"));
    run();
    expect(existsSync(join(dir, "claude"))).toBe(false);
    expect(existsSync(join(dir, "codex", "hooks.json"))).toBe(true);
  });
});

describe("codexHook", () => {
  it("never looks up node by name on Windows", () => {
    const { command } = codexHook("C:\\Program Files\\nodejs\\node.exe", "C:\\it's me\\app\\bin\\session-end.mjs", "win32");
    expect(command).toMatch(/^[A-Z]:\\\S+\\powershell\.exe -NoProfile/i);
    expect(command).toContain(`"& 'C:\\Program Files\\nodejs\\node.exe' 'C:\\it''s me\\app\\bin\\session-end.mjs'"`);
    expect(findHook({ hooks: { SessionEnd: [{ hooks: [{ type: "command", command }] }] } })).toBeDefined();
  });

  // Codex passes the line to one of these two, in the folder of the project.
  it.runIf(process.platform === "win32").each(["cmd", "powershell"])("runs the right node through %s", (shell) => {
    writeFileSync(join(dir, "node.cmd"), "@echo planted");
    mkdirSync(join(dir, "it's app", "bin"), { recursive: true });
    const script = join(dir, "it's app", "bin", "session-end.mjs");
    writeFileSync(script, 'console.log("ours")');
    const { command } = codexHook(process.execPath, script);
    const options = { cwd: dir, encoding: "utf-8", input: "{}" };
    const result = shell === "cmd"
      ? spawnSync("cmd.exe", ["/C", `"${command}"`], { ...options, windowsVerbatimArguments: true })
      : spawnSync("powershell.exe", ["-NoProfile", "-Command", command], options);
    expect(result.stdout.trim()).toBe("ours");
  }, 30_000);

  it.skipIf(process.platform === "win32")("survives spaces and quotes in a shell", () => {
    const { command } = codexHook("echo", "/it's a $HOME/app/bin/session-end.mjs", "linux");
    expect(spawnSync("sh", ["-c", command], { encoding: "utf-8" }).stdout).toBe("/it's a $HOME/app/bin/session-end.mjs\n");
  });
});

describe("new repo", () => {
  it("makes one commit on main without any git settings", () => {
    vi.stubEnv("GIT_CONFIG_GLOBAL", join(dir, "none"));
    vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
    const repo = join(dir, "repo");
    writeTemplate(repo, "me/heat");
    commitTemplate(repo, { name: "me", email: "1+me@users.noreply.github.com" });
    const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf-8" }).trim();
    expect(git("log", "--format=%D|%ae|%s")).toBe("HEAD -> main|1+me@users.noreply.github.com|Initial commit: ai-heatmap [skip ci]");
    expect(git("ls-files")).toContain(".github/workflows/deploy.yml");
    const workflow = readFileSync(join(repo, ".github/workflows/deploy.yml"), "utf-8");
    const refs = workflow.match(/repository: seunggabi\/ai-heatmap\r?\n +ref: .*/g).map((m) => m.split("ref: ")[1]);
    expect(refs).toEqual([expect.stringMatching(/^[\da-f]{40}$/), refs[0]]); // the same commit twice, never a branch
    // A dependency must not run in the job that can push.
    const jobs = workflow.split(/^ {2}(?=[\w-]+:\r?$)/m).filter((job) => job.includes("contents: write"));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).not.toMatch(/\bnp[mx]\b/);
    expect(workflow).not.toContain("write-all");
    expect(git("ls-files")).toContain("src/lib/heatmap.mjs"); // api/ and vite.config.ts import it
    expect(readFileSync(join(repo, "README.md"), "utf-8")).toContain("https://me.github.io/heat/heatmap.svg");
    expect(readFileSync(join(repo, "README.md"), "utf-8")).toContain("What is public");
    // The release on npm can be old, and up to 1.17 it puts the serial number in a public file name.
    for (const file of ["README.md", "package.json"]) {
      const text = readFileSync(join(repo, file), "utf-8");
      expect(text).toContain("github:seunggabi/ai-heatmap update --repo me/heat");
      expect(text).not.toMatch(/npx (--yes )?ai-heatmap/);
    }
  });
});

it.skipIf(process.platform === "win32")("deploy.yml draws the data of an upload that came in while it ran", () => {
  vi.stubEnv("GIT_CONFIG_GLOBAL", join(dir, "none"));
  vi.stubEnv("GITHUB_REF_NAME", "main");
  const git = (cwd, ...args) => execFileSync("git", args, { cwd: join(dir, cwd), encoding: "utf-8", stdio: "pipe" }).trim();
  const upload = (cwd, data) => {
    writeFileSync(join(dir, cwd, "public", "data.json"), data);
    git(cwd, "add", "public");
    git(cwd, "-c", "user.name=me", "-c", "user.email=me@example.com", "commit", "-qm", "upload");
    git(cwd, "push", "-q", "origin", "HEAD:main");
  };
  git(".", "init", "-q", "--bare", "origin");
  git("origin", "symbolic-ref", "HEAD", "refs/heads/main");
  git(".", "clone", "-q", "origin", "first");
  mkdirSync(join(dir, "first", "public"));
  upload("first", "one");
  git(".", "clone", "-q", "origin", "runner");
  mkdirSync(join(dir, "runner", ".ai-heatmap", "bin"), { recursive: true });
  writeFileSync(
    join(dir, "runner", ".ai-heatmap", "bin", "cli.mjs"),
    'import { copyFileSync } from "node:fs"; copyFileSync("public/data.json", "public/heatmap.svg");',
  );
  upload("first", "two");

  const workflow = readFileSync(join(import.meta.dirname, "../.github/workflows/deploy.yml"), "utf-8");
  const script = workflow.match(/run: \|\n((?: {10}.*\n|\n)+)/)[1].replace(/^ {10}/gm, "");
  const run = () => spawnSync("bash", ["-e", "-c", script], { cwd: join(dir, "runner"), encoding: "utf-8" });
  expect(run().status).toBe(0);
  expect(git("origin", "show", "main:public/data.json")).toBe("two");
  expect(git("origin", "show", "main:public/heatmap.svg")).toBe("two");
  const head = git("origin", "rev-parse", "main");
  expect(run().status).toBe(0);
  expect(git("origin", "rev-parse", "main")).toBe(head); // nothing changed, no commit
}, 30_000);

it("shows commands that do not use the release on npm in --help", () => {
  const help = spawnSync(process.execPath, [join(import.meta.dirname, "../bin/cli.mjs"), "--help"], { encoding: "utf-8" }).stdout;
  expect(help).toContain("github:seunggabi/ai-heatmap hook install");
  expect(help).not.toMatch(/npx (--yes )?ai-heatmap/);
});

describe("ensurePages", () => {
  it("turns the page on only when it is off", () => {
    let on = false;
    const api = vi.fn((args) => {
      if (args.includes(".private")) return "false\n";
      if (args.includes("POST")) on = true;
      else if (!on) throw new Error("HTTP 404");
      return "https://me.github.io/heat/\n";
    });
    expect(ensurePages("me/heat", { api })).toEqual({ url: "https://me.github.io/heat/", enabled: true });
    expect(ensurePages("me/heat", { api })).toEqual({ url: "https://me.github.io/heat/", enabled: false });
  });
});

it("does not publish a page for a private repo", () => {
  const api = vi.fn((args) => {
    if (args.includes(".private")) return "true\n";
    throw new Error("HTTP 404");
  });
  expect(ensurePages("me/heat", { api, log: () => {} })).toEqual({ enabled: false });
  expect(api.mock.calls.flat(2)).not.toContain("POST");
});

describe("ensureWorkflowScope", () => {
  const scope = (value) => () => `HTTP/2.0 200 OK\r\nX-Oauth-Scopes: ${value}\r\n\r\n{}`;
  const options = { log: () => {}, interactive: true };

  it("asks only when the scope is missing", () => {
    const refresh = vi.fn();
    ensureWorkflowScope({ ...options, headers: scope("repo, workflow"), refresh });
    ensureWorkflowScope({ ...options, headers: () => "HTTP/2.0 200 OK\r\n\r\n{}", refresh });
    expect(refresh).not.toHaveBeenCalled();
    let headers = scope("repo");
    ensureWorkflowScope({ ...options, headers: () => headers(), refresh: () => (headers = scope("repo, workflow")) });
  });

  it("stops when it cannot get the scope", () => {
    expect(() => ensureWorkflowScope({ ...options, headers: scope("repo"), refresh: () => {} })).toThrow(/not added/);
    expect(() => ensureWorkflowScope({ ...options, interactive: false, headers: scope("repo") })).toThrow(/gh auth refresh/);
  });
});
