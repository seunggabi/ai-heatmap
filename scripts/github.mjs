import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** Works without an npm release, unlike `npx ai-heatmap`. */
export const NPX = "npx --yes --allow-git=root github:seunggabi/ai-heatmap";

/** Someone else changed the file or the branch between our read and our write. */
export class ConflictError extends Error {}

const linuxFamily = () => {
  try {
    return readFileSync("/etc/os-release", "utf-8").match(/^ID(_LIKE)?=.*$/gm).join(" ");
  } catch {
    return "";
  }
};

export function missingGhMessage(platform = process.platform, linux = linuxFamily()) {
  let command;
  if (platform === "darwin") command = "brew install gh";
  if (platform === "win32") command = "winget install --id GitHub.cli";
  if (platform === "linux") {
    if (/debian|ubuntu/.test(linux)) command = "sudo apt install gh";
    else if (/fedora|rhel/.test(linux)) command = "sudo dnf install gh";
    else if (/arch/.test(linux)) command = "sudo pacman -S github-cli";
  }
  const how = command ? `Install it with:\n\n  ${command}\n\nOther ways: https://cli.github.com` : "Install it from https://cli.github.com";
  return `GitHub CLI (gh) is not installed. ${how}\nThen open a new terminal and run the same command again.`;
}

function gh(args, input) {
  try {
    return execFileSync("gh", args, {
      input: input ?? "",
      stdio: "pipe", // errors are reported by whoever catches them
      encoding: "utf-8",
      timeout: 60_000,
      maxBuffer: 256 * 1024 * 1024,
      windowsHide: true,
    });
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error(missingGhMessage());
    }
    const detail = (err.stderr || err.message).trim();
    const Type = /HTTP 409|HTTP 422.*sha|sha.*HTTP 422/is.test(detail) ? ConflictError : Error;
    const error = new Type(`gh ${args.slice(0, 2).join(" ")} failed: ${detail}`);
    error.exitCode = err.status;
    throw error;
  }
}

function isLoggedIn() {
  try {
    gh(["api", "user", "--jq", ".login"]);
    return true;
  } catch (err) {
    if (err.exitCode === 4 || /HTTP 401/.test(err.message)) return false; // 4: gh has no login
    if (/HTTP 403/.test(err.message)) return true; // a token that may not read its own user
    throw err;
  }
}

/** Continue with GitHub's own login when there is none, instead of stopping. */
export function ensureLogin({
  log = console.log,
  interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  loggedIn = isLoggedIn,
  login = () => spawnSync("gh", ["auth", "login", "--hostname", "github.com", "--web"], { stdio: "inherit" }),
} = {}) {
  if (loggedIn()) return;
  if (!interactive) {
    throw new Error("Not logged in to GitHub. Run `gh auth login`, then run the same command again.");
  }
  log("You are not logged in to GitHub yet, so let's do that first.\n");
  login();
  if (!loggedIn()) throw new Error("The GitHub login did not finish. Run the same command to try again.");
  log("");
}

export function resolveRepo(repo) {
  if (repo?.includes("/")) return repo;
  const owner = gh(["api", "user", "--jq", ".login"]).trim();
  return `${owner}/${repo || `${owner}-ai-heatmap`}`;
}

export function assertCanPush(repo) {
  const owner = repo.split("/")[0];
  let push;
  try {
    push = gh(["api", `repos/${repo}`, "--jq", ".permissions.push"]).trim();
  } catch (err) {
    if (!/HTTP 404/.test(err.message)) throw err;
    throw new Error(
      `${repo} does not exist, or your GitHub login cannot see it. To create a heatmap repo, run:\n\n  ${NPX} init`,
    );
  }
  if (push !== "true") {
    throw new Error(
      `Your GitHub login cannot push to ${repo}. Run \`gh auth login\` and log in as ${owner}, ` +
        `or \`gh auth switch --user ${owner}\` if that account is already added.`,
    );
  }
}

/** File name -> blob sha for everything in public/, all from one moment. */
export function listPublic(repo) {
  try {
    const files = JSON.parse(gh(["api", `repos/${repo}/contents/public`]));
    return new Map(files.filter((f) => f.type === "file").map((f) => [f.name, f.sha]));
  } catch (err) {
    if (/HTTP 404/.test(err.message)) return new Map(); // first upload
    throw err;
  }
}

export function readBlob(repo, sha) {
  return gh(["api", `repos/${repo}/git/blobs/${sha}`, "-H", "Accept: application/vnd.github.raw+json"]);
}

export function putPublic(repo, name, text, sha) {
  const body = {
    message: `Update public/${name} (${new Date().toISOString().slice(0, 10)})`,
    content: Buffer.from(text).toString("base64"),
    ...(sha && { sha }),
  };
  gh(["api", `repos/${repo}/contents/public/${name}`, "-X", "PUT", "--input", "-", "--silent"], JSON.stringify(body));
}
