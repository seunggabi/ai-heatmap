import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import * as github from "../scripts/github.mjs";

/** Delete the heatmap repo, and the local copy that `init` left in the current folder. */
export function deleteHeatmap(repoArg) {
  const repo = github.resolveRepo(repoArg);
  console.log(`Deleting GitHub repo: ${repo}...`);
  github.deleteRepo(repo);
  console.log(`Deleted ${repo}`);
  console.log("If your GitHub profile shows the heatmap, remove its ai-heatmap block from that README too.");

  const dir = resolve(process.cwd(), repo.split("/")[1]);
  if (!existsSync(dir)) return;
  rmSync(dir, { recursive: true, force: true });
  console.log(`Removed ${dir}`);
}
