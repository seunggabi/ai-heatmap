import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import os from "node:os";
import { generateSvg } from "../scripts/generate-svg.mjs";
import { addToProfile, withHeatmap } from "../scripts/profile.mjs";

const PAGE = "https://me.github.io/me-ai-heatmap/";

describe("withHeatmap", () => {
  it("adds the block at the end and keeps the rest", () => {
    const after = withHeatmap("# Me\n\nHello\n", PAGE);
    expect(after.startsWith("# Me\n\nHello\n\n<!-- ai-heatmap:start -->\n")).toBe(true);
    expect(after).toContain(`srcset="${PAGE}profile-dark.svg"`);
    expect(after).toContain(`src="${PAGE}profile-light.svg"`);
    expect(withHeatmap(after, PAGE.slice(0, -1))).toBe(after);
  });

  it("updates the block where it was moved to", () => {
    const moved = `${withHeatmap("top", "https://old.example")}\nbottom $& $1\n`;
    const after = withHeatmap(moved, PAGE);
    expect(after).toMatch(/^top\n\n<!--[\s\S]*-->\n\nbottom \$& \$1\n$/);
    expect(after).not.toContain("old.example");
    expect(after.match(/ai-heatmap:start/g)).toHaveLength(1);
  });

  it("keeps Windows line endings", () => {
    expect(withHeatmap("a\r\nb\r\n", PAGE).replaceAll("\r\n", "")).not.toContain("\n");
  });
});

describe("addToProfile", () => {
  let gh;
  const run = () => addToProfile({ repo: "me/me-ai-heatmap", log: () => {}, gh });
  beforeEach(() => {
    gh = {
      ensureLogin: () => {},
      resolveRepo: (r) => r ?? "me/me-ai-heatmap",
      assertCanPush: () => {},
      ensurePages: () => ({ url: PAGE, enabled: false }),
      isMissingOrEmpty: () => false,
      findReadme: () => ({ name: "readme.md", sha: "abc" }),
      readBlob: () => "# Me\n",
      createPublicRepo: vi.fn(),
      putFile: vi.fn(),
      startDeploy: vi.fn(),
    };
  });

  it("changes the README that is there", () => {
    run();
    expect(gh.createPublicRepo).not.toHaveBeenCalled();
    expect(gh.putFile).toHaveBeenCalledWith("me/me", "readme.md", withHeatmap("# Me\n", PAGE), expect.objectContaining({ sha: "abc" }));
    expect(gh.startDeploy).toHaveBeenCalledWith("me/me-ai-heatmap");
  });

  it("creates the profile repo when there is none", () => {
    gh.isMissingOrEmpty = () => true;
    run();
    expect(gh.createPublicRepo.mock.calls[0][0]).toBe("me/me");
    expect(gh.putFile.mock.calls[0][1]).toBe("README.md");
  });

  it("does not commit the same README again", () => {
    gh.readBlob = () => withHeatmap("# Me\n", PAGE);
    run();
    expect(gh.putFile).not.toHaveBeenCalled();
  });

  it("changes nothing without a page or with another kind of README", () => {
    gh.findReadme = () => ({ name: "README.rst", sha: "abc" });
    expect(run).toThrow(/README\.rst/);
    gh.ensurePages = () => ({ enabled: false });
    expect(run).toThrow(/page is off/);
    expect(gh.putFile).not.toHaveBeenCalled();
  });
});

describe("generateSvg", () => {
  let dir;
  beforeEach(() => mkdirSync(join((dir = mkdtempSync(join(os.tmpdir(), "ai heatmap "))), "public")));
  afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

  it("draws the profile images with the last year only", () => {
    const days = Array.from({ length: 400 }, (_, i) => ({
      date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), count: 1, level: 1,
    }));
    writeFileSync(join(dir, "public", "data.json"), JSON.stringify(days));
    generateSvg({ dir, log: () => {} });
    const read = (name) => readFileSync(join(dir, "public", name), "utf-8");
    expect(read("heatmap.svg")).toContain("across 400 days");
    for (const name of ["profile-light.svg", "profile-dark.svg"]) {
      expect(read(name)).toContain("across 365 days");
      expect(read(name)).not.toContain("Daily avg");
    }
    expect(read("profile-dark.svg")).toContain("#0d1117");
  });
});
