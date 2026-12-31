#!/usr/bin/env node
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readConfig } from "../scripts/config.mjs";
import { resolveRepo } from "../scripts/github.mjs";
import { upload } from "../scripts/upload.mjs";
import * as hook from "./hook.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

const [command, ...args] = process.argv.slice(2);

const HELP = `
ai-heatmap - AI usage cost heatmap

Commands:
  init          [--repo <name>]        Create a new heatmap repo and generate initial data
  update        [--repo <owner/repo>]  Generate data + push to repo
                [--name <machine>]
  hook install  [--repo <name>]        Set up this computer: create the public repo if there is none,
                                       upload, and repeat after every Claude Code and Codex session
                [--name <machine>]
  hook uninstall                       Stop uploading after sessions
  hook status                          Show the hook and the last upload
  generate-svg                         Generate heatmap.svg from data.json
  delete        [--repo <name>]        Delete the heatmap GitHub repo
  deploy        [--repo <name>]        Deploy to Vercel (SVG API endpoint)

Options:
  --repo <name>           Target repo (default: {user}-ai-heatmap)
  --name <machine>        Machine name for per-device data file (default: anonymous id)
  --since YYYYMMDD        Start date (update only)
  --until YYYYMMDD        End date (update only)

Examples:
  npx ai-heatmap init
  npx ai-heatmap init --repo my-heatmap
  npx ai-heatmap update
  npx ai-heatmap update --name=mac
  npx ai-heatmap update --repo owner/repo-name
  npx ai-heatmap hook install
  npx ai-heatmap delete
  npx ai-heatmap deploy
`;

function getArg(flag) {
  const inline = args.find((a) => a.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
}

function orExit(step) {
  try {
    step();
  } catch (err) {
    console.error(`\nError: ${err.message}`);
    process.exit(1);
  }
}

switch (command) {
  case "init": {
    const script = resolve(__dirname, "init.mjs");
    const repoName = getArg("--repo") || args[0] || "";
    execSync(`node ${script} ${repoName}`, { stdio: "inherit" });
    break;
  }
  case "update": {
    orExit(() =>
      upload({
        repo: resolveRepo(getArg("--repo")),
        name: getArg("--name") ?? readConfig().name,
        since: getArg("--since"),
        until: getArg("--until"),
        log: console.log,
      }),
    );
    break;
  }
  case "hook": {
    const action = { install: hook.install, uninstall: hook.uninstall, status: hook.status }[args[0]];
    if (!action) {
      console.log(HELP);
      process.exit(1);
    }
    orExit(() => action({ repo: getArg("--repo") ?? undefined, name: getArg("--name") ?? undefined }));
    break;
  }
  case "delete": {
    const script = resolve(__dirname, "delete.mjs");
    const repoName = getArg("--repo") || args[0] || "";
    execSync(`node ${script} ${repoName}`, { stdio: "inherit" });
    break;
  }
  case "generate-svg": {
    const svgScript = resolve(root, "scripts/generate-svg.mjs");
    execSync(`node ${svgScript}`, { stdio: "inherit", cwd: process.cwd() });
    break;
  }
  case "deploy": {
    try {
      execSync("vercel --version", { stdio: "ignore" });
    } catch {
      console.log("Installing Vercel CLI...");
      execSync("npm install -g vercel", { stdio: "inherit" });
    }
    // Determine target directory: --repo > positional arg > auto-detect {user}-ai-heatmap > cwd
    let deployDir = process.cwd();
    const repoArg = getArg("--repo") || args[0];
    if (repoArg) {
      deployDir = resolve(process.cwd(), repoArg);
    } else {
      try {
        const owner = execSync("gh api user --jq .login", { encoding: "utf-8" }).trim();
        const autoDir = resolve(process.cwd(), `${owner}-ai-heatmap`);
        if (existsSync(autoDir)) {
          deployDir = autoDir;
        }
      } catch {}
    }
    console.log(`Deploying from ${deployDir}...`);
    try {
      execSync("git pull", { cwd: deployDir, stdio: "inherit" });
    } catch {
      console.log("git pull skipped (not a git repo or no remote)");
    }
    execSync(`vercel --prod`, {
      cwd: deployDir,
      stdio: "inherit",
    });
    break;
  }
  default:
    console.log(HELP);
}
