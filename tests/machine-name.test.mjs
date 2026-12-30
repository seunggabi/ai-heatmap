import { describe, expect, it } from "vitest";
import os from "node:os";
import { anonymousName, legacyName, pickMachineName } from "../scripts/machine-name.mjs";

const ids = { legacy: "SERIAL123", anonymous: "pc-0a1b2c3d" };

describe("machine names", () => {
  it("does not reveal the serial number or the hostname", () => {
    const name = anonymousName();
    expect(name).toMatch(/^pc-[0-9a-f]{8}$/);
    expect(anonymousName()).toBe(name);
    expect(name).not.toContain(legacyName());
    expect(name).not.toContain(os.hostname());
  });

  it("uses the anonymous name on a new computer", () => {
    expect(pickMachineName({ files: ["data.json", "data-OTHER.json"], ...ids })).toBe("pc-0a1b2c3d");
  });

  it("keeps the file this computer already has", () => {
    expect(pickMachineName({ files: ["data-SERIAL123.json"], ...ids })).toBe("SERIAL123");
  });

  it("refuses a second file for the same computer", () => {
    expect(() => pickMachineName({ explicit: "mac", files: ["data-SERIAL123.json"], ...ids })).toThrow(/twice/);
    expect(pickMachineName({ explicit: "mac", files: ["data-mac.json", "data-SERIAL123.json"], ...ids })).toBe("mac");
    expect(pickMachineName({ explicit: "mac", files: [], ...ids })).toBe("mac");
  });

  it("refuses names that would change the path", () => {
    expect(() => pickMachineName({ explicit: "../x", files: [], ...ids })).toThrow(/Invalid/);
  });
});
