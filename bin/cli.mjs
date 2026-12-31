#!/usr/bin/env node
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { readConfig } from "../scripts/config.mjs";
import { generateSvg } from "../scripts/generate-svg.mjs";
import { NPX, resolveRepo } from "../scripts/github.mjs";
import { addToProfile } from "../scripts/profile.mjs";
import { upload } from "../scripts/upload.mjs";
import { askYes } from "./ask.mjs";
import { deleteHeatmap } from "./delete.mjs";
import * as hook from "./hook.mjs";
import { init } from "./init.mjs";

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
  profile       [--repo <name>]        Show the heatmap on your GitHub profile README
  generate-svg                         Generate the SVG images from data.json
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

/** Ask on the first computer only. The profile is public, so never change it without a yes. */
function offerProfile({ repo, created, page }) {
  if (!page.url) return;
  if (!created || !process.stdin.isTTY || !process.stdout.isTTY) {
    console.log(`Show it on your GitHub profile: ${NPX} profile`);
    return;
  }
  askYes("\nShow the heatmap, with its total cost, on your public GitHub profile?", () =>
    orExit(() => addToProfile({ repo })),
  );
}

switch (command) {
  case "init":
    orExit(() => init(getArg("--repo") || args[0]));
    break;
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
    orExit(() => {
      const result = action({ repo: getArg("--repo") ?? undefined, name: getArg("--name") ?? undefined });
      if (args[0] === "install") offerProfile(result);
    });
    break;
  }
  case "profile":
    orExit(() => addToProfile({ repo: getArg("--repo") ?? readConfig().repo }));
    break;
  case "delete":
    orExit(() => deleteHeatmap(getArg("--repo") || args[0]));
    break;
  case "generate-svg":
    orExit(() => generateSvg());
    break;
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
