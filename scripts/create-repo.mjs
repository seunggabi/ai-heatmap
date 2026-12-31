import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import * as github from "./github.mjs";
import { NPX } from "./github.mjs";

const templateRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Write the files of a new heatmap repo into `targetDir`. */
export function writeTemplate(targetDir, repo) {
  const [owner, repoName] = repo.split("/");
  mkdirSync(targetDir, { recursive: true });

  // package.json
  const pkg = {
    name: repoName,
    version: "1.0.0",
    type: "module",
    scripts: {
      generate: "npx ai-heatmap generate",
      dev: "vite",
      build: "vite build",
      preview: "vite preview",
      update: `npx ai-heatmap update --repo ${owner}/${repoName}`,
    },
    dependencies: {
      react: "^19.2.4",
      "react-activity-calendar": "^3.1.1",
      "react-dom": "^19.2.4",
      "react-tooltip": "^5.30.0",
    },
    devDependencies: {
      "@types/node": "^22.15.0",
      "@types/react": "^19.2.14",
      "@types/react-dom": "^19.2.3",
      "@vercel/node": "^5.6.4",
      "@vitejs/plugin-react": "^5.1.4",
      typescript: "^5.9.3",
      vite: "^7.3.1",
    },
  };
  writeFileSync(
    resolve(targetDir, "package.json"),
    JSON.stringify(pkg, null, 2),
  );

  // Copy template files
  const filesToCopy = [
    "index.html",
    "vite.config.ts",
    "tsconfig.json",
    "vercel.json",
  ];
  for (const f of filesToCopy) {
    copyFileSync(resolve(templateRoot, f), resolve(targetDir, f));
  }

  // .gitignore (npm renames .gitignore to .npmignore during install, so generate it)
  writeFileSync(resolve(targetDir, ".gitignore"), "node_modules\ndist\n");

  // Copy src/
  mkdirSync(resolve(targetDir, "src"), { recursive: true });
  const srcFiles = ["main.tsx", "App.tsx", "App.css", "vite-env.d.ts"];
  for (const f of srcFiles) {
    copyFileSync(
      resolve(templateRoot, "src", f),
      resolve(targetDir, "src", f),
    );
  }

  // Copy src/lib/
  mkdirSync(resolve(targetDir, "src/lib"), { recursive: true });
  const libFiles = ["constants.ts", "utils.ts", "svg-builder.ts"];
  for (const f of libFiles) {
    copyFileSync(
      resolve(templateRoot, "src/lib", f),
      resolve(targetDir, "src/lib", f),
    );
  }

  // Copy api/
  mkdirSync(resolve(targetDir, "api"), { recursive: true });
  copyFileSync(
    resolve(templateRoot, "api/heatmap.ts"),
    resolve(targetDir, "api/heatmap.ts"),
  );

  // Create public/ with config
  mkdirSync(resolve(targetDir, "public"), { recursive: true });
  copyFileSync(
    resolve(templateRoot, "public/heatmap.config.json"),
    resolve(targetDir, "public/heatmap.config.json"),
  );

  // README.md
  const pagesUrl = `https://${owner}.github.io/${repoName}`;
  const readmeLines = [
    `# ${repoName}`,
    "",
    "AI usage cost heatmap powered by [ai-heatmap](https://github.com/seunggabi/ai-heatmap).",
    "",
    `[![AI Heatmap](${pagesUrl}/heatmap.svg)](${pagesUrl}/)`,
    "",
    "## Usage",
    "",
    "```bash",
    `npx --yes clear-npx-cache && npx --yes ai-heatmap@latest update --repo ${repo}`,
    "```",
    "",
    "### Add another computer",
    "",
    "Uploads after every Claude Code and Codex session:",
    "",
    "```bash",
    `${NPX} hook install --repo ${repo}`,
    "```",
    "",
    "## Dynamic SVG (by Vercel, optional)",
    "",
    `Once deployed, it is served from https://${repoName}.vercel.app/api/heatmap?theme=blue&colorScheme=dark`,
    "",
    "```bash",
    "npx --yes clear-npx-cache && npx --yes ai-heatmap@latest deploy",
    "```",
    "",
  ];
  writeFileSync(resolve(targetDir, "README.md"), readmeLines.join("\n"));

  // GitHub Actions workflow
  const workflowDir = resolve(targetDir, ".github/workflows");
  mkdirSync(workflowDir, { recursive: true });
  copyFileSync(
    resolve(templateRoot, ".github/workflows/deploy.yml"),
    resolve(workflowDir, "deploy.yml"),
  );
}

function git(cwd, ...args) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf-8", stdio: "pipe", windowsHide: true });
  } catch (err) {
    if (err.code === "ENOENT") throw new Error("Git is not installed. Get it from https://git-scm.com");
    throw new Error(`git failed: ${(err.stderr || err.message).trim()}`);
  }
}

/** One commit on `main`, whatever this computer's git settings are. */
export function commitTemplate(dir, { name, email }) {
  git(dir, "init", "-q");
  git(dir, "symbolic-ref", "HEAD", "refs/heads/main"); // `init -b` needs git 2.28
  git(dir, "add", "-A");
  // Skip CI: there is no data to draw yet, and the first upload starts the deploy.
  git(
    dir, "-c", `user.name=${name}`, "-c", `user.email=${email}`, "-c", "commit.gpgsign=false",
    "commit", "-q", "--no-verify", "-m", "Initial commit: ai-heatmap [skip ci]",
  );
}

/**
 * Create the public repo. Also finishes a repo that is still empty because an
 * earlier attempt stopped halfway. `dir`, a new folder, keeps a local copy.
 */
export function createRepo(repo, { dir, log = console.log, gh = github } = {}) {
  gh.ensureWorkflowScope({ log });
  const target = dir ?? mkdtempSync(join(os.tmpdir(), "ai-heatmap-"));
  let pushed = false;
  try {
    writeTemplate(target, repo);
    commitTemplate(target, gh.noreplyIdentity());
    log(`Creating the public repo https://github.com/${repo} ...`);
    gh.createPublicRepo(repo);
    const url = `https://github.com/${repo}.git`;
    git(target, "remote", "add", "origin", url);
    // Use the gh login even when git itself has none. The longest `insteadOf` wins, so
    // naming the whole address keeps a global rule from turning it into an ssh one.
    git(
      target, "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential",
      "-c", `url.${url}.insteadOf=${url}`, "-c", `url.${url}.pushInsteadOf=${url}`,
      "push", "-q", "--no-verify", "-u", "origin", "main",
    );
    pushed = true;
  } finally {
    // Also remove a local copy that was never pushed, so the next attempt can start over.
    if (!dir || !pushed) rmSync(target, { recursive: true, force: true, maxRetries: 5 });
  }
}
