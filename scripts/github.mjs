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
    const Type = /HTTP 409|HTTP 422.*sha|sha.*HTTP 422|expected branch to point to/is.test(detail) ? ConflictError : Error;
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
  login = () => spawnSync("gh", ["auth", "login", "--hostname", "github.com", "--web", "--scopes", "workflow"], { stdio: "inherit" }),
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

/** True for a repo that does not exist, and for one without a first commit. */
export function isMissingOrEmpty(repo) {
  try {
    gh(["api", `repos/${repo}/contents/`, "--silent"]);
    return false;
  } catch (err) {
    if (/HTTP 404/.test(err.message)) return true;
    throw err;
  }
}

/** The new repo contains a workflow file, which GitHub only accepts with this scope. */
export function ensureWorkflowScope({
  log = console.log,
  interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY),
  headers = () => gh(["api", "-i", "user"]),
  refresh = () => spawnSync("gh", ["auth", "refresh", "--hostname", "github.com", "--scopes", "workflow"], { stdio: "inherit" }),
} = {}) {
  const missing = () => {
    const scopes = headers().match(/^x-oauth-scopes:(.*)$/im)?.[1]; // fine-grained tokens have no such header
    return scopes !== undefined && !scopes.split(",").some((s) => s.trim() === "workflow");
  };
  if (!missing()) return;
  const command = "gh auth refresh --hostname github.com --scopes workflow";
  if (!interactive) throw new Error(`Your GitHub login may not add workflows. Run \`${command}\`, then run the same command again.`);
  log("Creating the heatmap repo needs one more GitHub permission (workflow).\n");
  refresh();
  if (missing()) throw new Error(`The permission was not added. Run \`${command}\`, then run the same command again.`);
}

/** The commit is public, so sign it with GitHub's noreply address. */
export function noreplyIdentity() {
  const { id, login } = JSON.parse(gh(["api", "user"]));
  return { name: login, email: `${id}+${login}@users.noreply.github.com` };
}

export function createPublicRepo(repo, description = "AI usage cost heatmap") {
  try {
    gh(["repo", "create", repo, "--public", "--description", description]);
  } catch (err) {
    if (!/already exists/i.test(err.message)) throw err; // empty, from an earlier attempt
  }
}

export function deleteRepo(repo) {
  gh(["repo", "delete", repo, "--yes"]);
}

/**
 * Turn GitHub Pages on unless it is, on every install: an earlier attempt can have
 * stopped before this step. `url` is missing when it did not work.
 */
export function ensurePages(repo, { log = console.log, api = gh } = {}) {
  const url = () => api(["api", `repos/${repo}/pages`, "--jq", ".html_url"]).trim();
  try {
    try {
      return { url: url(), enabled: false };
    } catch (err) {
      if (!/HTTP 404/.test(err.message)) throw err;
    }
    // The page of a private repo is still public, so that is the owner's decision.
    if (api(["api", `repos/${repo}`, "--jq", ".private"]).trim() !== "false") {
      log(`${repo} is private, so its public page stays off. To turn it on: https://github.com/${repo}/settings/pages`);
      return { enabled: false };
    }
    api(["api", `repos/${repo}/pages`, "-X", "POST", "-f", "build_type=workflow", "--silent"]);
    return { url: url(), enabled: true };
  } catch (err) {
    log(`GitHub Pages could not be turned on: ${err.message}`);
    log(`Set Source to "GitHub Actions" in https://github.com/${repo}/settings/pages`);
    return { enabled: false };
  }
}

/** Uploads only start a deploy when the data changed, so a page turned on late needs a push. */
export function startDeploy(repo) {
  gh(["workflow", "run", "deploy.yml", "--repo", repo, "--ref", "main"]);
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

/** The newest commit of the default branch. */
export function readHead(repo) {
  const branch = gh(["api", `repos/${repo}`, "--jq", ".default_branch"]).trim();
  const oid = gh(["api", `repos/${repo}/git/ref/heads/${branch}`, "--jq", ".object.sha"]).trim();
  return { branch, oid };
}

/** File name -> blob sha for everything in public/, as of the commit `ref`. */
export function listPublic(repo, ref) {
  try {
    const files = JSON.parse(gh(["api", `repos/${repo}/contents/public${ref ? `?ref=${ref}` : ""}`]));
    return new Map(files.filter((f) => f.type === "file").map((f) => [f.name, f.sha]));
  } catch (err) {
    if (/HTTP 404/.test(err.message)) return new Map(); // first upload
    throw err;
  }
}

export function readBlob(repo, sha) {
  return gh(["api", `repos/${repo}/git/blobs/${sha}`, "-H", "Accept: application/vnd.github.raw+json"]);
}

/** The README in the root folder, the only one a GitHub profile shows. */
export function findReadme(repo) {
  const files = JSON.parse(gh(["api", `repos/${repo}/contents/`])).filter((f) => /^readme(\.|$)/i.test(f.name));
  return files.find((f) => /\.md$/i.test(f.name)) ?? files[0];
}

/** Write several files of public/ as one commit on top of `head`, or fail when the branch has moved on. */
export function commitPublic(repo, head, files) {
  const input = {
    branch: { repositoryNameWithOwner: repo, branchName: head.branch },
    expectedHeadOid: head.oid,
    message: { headline: `Update usage (${new Date().toISOString().slice(0, 10)})` },
    fileChanges: {
      additions: Object.entries(files).map(([name, text]) => ({
        path: `public/${name}`, contents: Buffer.from(text).toString("base64"),
      })),
    },
  };
  const query = "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }";
  gh(["api", "graphql", "--input", "-", "--silent"], JSON.stringify({ query, variables: { input } }));
}

export function putFile(repo, path, text, { sha, message }) {
  const body = {
    message,
    content: Buffer.from(text).toString("base64"),
    ...(sha && { sha }),
  };
  gh(["api", `repos/${repo}/contents/${path}`, "-X", "PUT", "--input", "-", "--silent"], JSON.stringify(body));
}
