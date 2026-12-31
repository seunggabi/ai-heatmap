import * as github from "./github.mjs";

const START = "<!-- ai-heatmap:start -->";
const END = "<!-- ai-heatmap:end -->";

/** The README with the heatmap at the end, or updated where it already is. */
export function withHeatmap(readme, pageUrl) {
  const page = pageUrl.replace(/\/*$/, "/");
  const eol = readme.includes("\r\n") ? "\r\n" : "\n";
  const block = [
    START,
    "### AI usage",
    "",
    `<a href="${page}">`,
    "  <picture>",
    `    <source media="(prefers-color-scheme: dark)" srcset="${page}profile-dark.svg">`,
    `    <img alt="Heatmap of my daily AI coding cost" src="${page}profile-light.svg" width="100%">`,
    "  </picture>",
    "</a>",
    "",
    "Daily AI coding cost, built with [ai-heatmap](https://github.com/seunggabi/ai-heatmap).",
    END,
  ].join(eol);
  const from = readme.indexOf(START);
  const to = readme.indexOf(END, from);
  if (from !== -1 && to !== -1) return readme.slice(0, from) + block + readme.slice(to + END.length);
  const before = readme.trimEnd();
  return `${before}${before && eol + eol}${block}${eol}`;
}

/** Show the heatmap on the GitHub profile, which is the README of the public repo {user}/{user}. */
export function addToProfile({ repo: repoArg, log = console.log, gh = github } = {}) {
  gh.ensureLogin({ log });
  const repo = gh.resolveRepo(repoArg);
  const user = gh.resolveRepo().split("/")[0];
  const profile = `${user}/${user}`;
  gh.assertCanPush(repo);
  const page = gh.ensurePages(repo, { log });
  if (!page.url) throw new Error(`The profile shows images from the page of ${repo}, and that page is off.`);

  const isNew = gh.isMissingOrEmpty(profile);
  const file = isNew ? undefined : gh.findReadme(profile);
  if (file && !/\.md$/i.test(file.name)) {
    throw new Error(`${profile} has a ${file.name}, and only a README.md can be changed.`);
  }
  const before = file ? gh.readBlob(profile, file.sha) : "";
  const after = withHeatmap(before, page.url);
  if (isNew) gh.createPublicRepo(profile, "My GitHub profile");
  if (after === before) {
    log("The heatmap is already on your profile.");
  } else {
    gh.putFile(profile, file?.name ?? "README.md", after, { sha: file?.sha, message: "docs: add AI usage heatmap" });
    log(`Added the heatmap to https://github.com/${user}`);
  }
  // A page from an older version has no profile images yet, and only a deploy draws them.
  try {
    gh.startDeploy(repo);
    log("The image is ready in a few minutes.");
  } catch (err) {
    log(`The image appears after the next upload, because the deploy could not be started: ${err.message}`);
  }
}
