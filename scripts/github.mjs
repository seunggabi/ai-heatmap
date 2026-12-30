import { execFileSync } from "node:child_process";

/** Someone else changed the file or the branch between our read and our write. */
export class ConflictError extends Error {}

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
      throw new Error("GitHub CLI (gh) not found. Install it from https://cli.github.com and run `gh auth login`.");
    }
    const detail = (err.stderr || err.message).trim();
    const Type = /HTTP 409|HTTP 422.*sha|sha.*HTTP 422/is.test(detail) ? ConflictError : Error;
    throw new Type(`gh ${args.slice(0, 2).join(" ")} failed: ${detail}`);
  }
}

export function resolveRepo(repo) {
  if (repo?.includes("/")) return repo;
  const owner = gh(["api", "user", "--jq", ".login"]).trim();
  return `${owner}/${repo || `${owner}-ai-heatmap`}`;
}

export function canPush(repo) {
  return gh(["api", `repos/${repo}`, "--jq", ".permissions.push"]).trim() === "true";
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
