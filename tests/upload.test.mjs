import { beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { ConflictError } from "../scripts/github.mjs";
import { upload } from "../scripts/upload.mjs";

const isoDay = (ago) => {
  const d = new Date();
  d.setDate(d.getDate() - ago);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const usage = (ago, cost, tokens = Math.round(cost * 1000)) => ({ date: isoDay(ago), totalCost: cost, totalTokens: tokens });

// GitHub's contents API in memory: a write needs the sha of the current version.
function fakeGithub() {
  const files = new Map();
  const blobs = new Map();
  const shaOf = (text) => createHash("sha1").update(text).digest("hex");
  return {
    files,
    puts: [],
    listPublic: () => new Map([...files].map(([name, text]) => [name, shaOf(text)])),
    readBlob: (_, sha) => blobs.get(sha),
    putPublic(_, name, text, sha) {
      const current = files.get(name);
      if ((current && shaOf(current)) !== sha) throw new ConflictError("HTTP 409");
      files.set(name, text);
      blobs.set(shaOf(text), text);
      this.puts.push(name);
    },
    cost(name, ago) {
      return JSON.parse(files.get(name)).find((d) => d.date === isoDay(ago))?.count;
    },
  };
}

let gh;
const send = (name, days, extra) =>
  upload({ repo: "o/r", name, gh, collect: () => days, wait: () => {}, pickName: ({ explicit }) => explicit, ...extra });

beforeEach(() => {
  gh = fakeGithub();
});

describe("upload", () => {
  it("adds up two computers", () => {
    send("a", [usage(1, 2)]);
    send("b", [usage(1, 3), usage(0, 1)]);
    expect(gh.cost("data.json", 1)).toBe(5);
    expect(gh.cost("data.json", 0)).toBe(1);
  });

  it("does not lower days whose local logs are gone", () => {
    send("a", [usage(40, 9), usage(1, 2)]);
    send("a", [usage(1, 2), usage(0, 1)]);
    expect(gh.cost("data-a.json", 40)).toBe(9);
    expect(gh.cost("data.json", 40)).toBe(9);
  });

  it("makes no commit when nothing changed", () => {
    send("a", [usage(1, 2)]);
    gh.puts.length = 0;
    send("a", [usage(1, 2)]);
    expect(gh.puts).toEqual([]);
  });

  it("redoes the merge when another computer uploads in between", () => {
    send("a", [usage(1, 2)]);
    let raced = false;
    const original = gh.putPublic;
    gh.putPublic = function (repo, name, text, sha) {
      if (name === "data.json" && !raced) {
        raced = true;
        send("b", [usage(1, 3)]);
      }
      return original.call(this, repo, name, text, sha);
    };
    send("a", [usage(1, 2), usage(0, 4)]);
    expect(gh.cost("data.json", 1)).toBe(5);
    expect(gh.cost("data.json", 0)).toBe(4);
  });

  it("writes nothing when another computer's file cannot be read", () => {
    send("a", [usage(1, 2)]);
    const before = gh.files.get("data.json");
    gh.readBlob = () => {
      throw new Error("network");
    };
    expect(() => send("a", [usage(0, 1)])).toThrow("network");
    expect(gh.files.get("data.json")).toBe(before);
  });

  it("refuses to upload the same logs under a second name", () => {
    send("mac", [usage(3, 2), usage(1, 2)]);
    expect(() => send("pc-1", [usage(3, 2), usage(1, 5)])).toThrow(/--name mac/);
    expect(gh.files.has("data-pc-1.json")).toBe(false);
  });
});
