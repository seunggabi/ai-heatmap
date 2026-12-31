#!/usr/bin/env node
// Create the heatmap repo and keep a local copy of it in the current folder.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { execSync } from "node:child_process";
import { readConfig } from "../scripts/config.mjs";
import { createRepo } from "../scripts/create-repo.mjs";
import * as github from "../scripts/github.mjs";
import { upload } from "../scripts/upload.mjs";

try {
  github.ensureLogin();
  const repo = github.resolveRepo(process.argv[2]);
  const repoName = repo.split("/")[1];
  const dir = resolve(process.cwd(), repoName);
  if (existsSync(dir)) throw new Error(`${dir} already exists`);
  if (!github.isMissingOrEmpty(repo)) {
    throw new Error(`${repo} already exists. To connect this computer to it, run:\n\n  ${github.NPX} hook install --repo ${repo}`);
  }
  createRepo(repo, { dir });
  github.ensurePages(repo);
  upload({ repo, name: readConfig().name, log: console.log });
  console.log(`
Done! Your heatmap repo is ready:
  cd ${repoName}
  npm install
  npm run dev             # Preview locally

Upload after every Claude Code and Codex session:
  ${github.NPX} hook install --repo ${repo}
`);
} catch (err) {
  console.error(`\nError: ${err.message}`);
  process.exit(1);
}

if (process.stdin.isTTY) {
  // Ask to star the repo
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.question("⭐ Star https://github.com/seunggabi/ai-heatmap ? (y/n) ", (answer) => {
    rl.close();
    if (answer.toLowerCase() === "y") {
      try {
        execSync("gh api user/starred/seunggabi/ai-heatmap -X PUT", { stdio: "ignore" });
        console.log("Thanks for starring! ⭐");
      } catch {
        console.log("Star skipped (gh CLI not available or auth needed).");
      }
    }
  });
}
