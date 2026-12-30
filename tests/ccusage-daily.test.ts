import { describe, it, expect } from "vitest";
// @ts-expect-error plain .mjs script without types
import { parseDaily } from "../scripts/ccusage-daily.mjs";

const raw = (entry: object) => JSON.stringify({ daily: [entry] });

describe("parseDaily", () => {
  it("reads the old `date` field", () => {
    expect(parseDaily(raw({ date: "2026-02-01", totalCost: 1 }))[0].date).toBe("2026-02-01");
  });

  it("reads the new `period` field", () => {
    expect(parseDaily(raw({ period: "2026-12-30", totalCost: 2 }))[0]).toMatchObject({
      date: "2026-12-30",
      totalCost: 2,
    });
  });

  it("throws instead of returning entries without a date", () => {
    expect(() => parseDaily(raw({ day: "2026-12-30" }))).toThrow(/no usable date/);
    expect(() => parseDaily("{}")).toThrow(/daily/);
  });
});
