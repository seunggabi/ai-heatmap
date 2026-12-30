import { describe, expect, it } from "vitest";
import { buildActivities, keepHighest, mergeMachines, sharedDays } from "../scripts/heatmap-data.mjs";

const day = (date, count, totalTokens = count * 100) => ({ date, count, level: 0, totalTokens, inputTokens: totalTokens });

describe("buildActivities", () => {
  it("fills 365 days and sums entries of the same date", () => {
    const entry = { date: "2026-12-30", totalCost: 1.5, totalTokens: 10, modelBreakdowns: [{ modelName: "a", cost: 1.5 }] };
    const days = buildActivities([entry, entry], new Date(2026, 11, 30, 12));
    expect(days).toHaveLength(365);
    expect(days.at(-1)).toMatchObject({
      date: "2026-12-30", count: 3, level: 4, totalTokens: 20, modelBreakdowns: [{ model: "a", cost: 3 }],
    });
    expect(days[0]).toEqual({ date: "2025-12-31", count: 0, level: 0 });
  });
});

describe("keepHighest", () => {
  it("never lowers a day that is already uploaded", () => {
    const kept = keepHighest([day("2026-01-01", 10), day("2026-01-02", 5)], [day("2026-01-01", 0), day("2026-01-02", 7)]);
    expect(kept.map((d) => d.count)).toEqual([10, 7]);
  });

  it("keeps days that fell out of the new range", () => {
    expect(keepHighest([day("2025-01-01", 3)], [day("2026-01-01", 1)]).map((d) => d.date)).toEqual(["2025-01-01", "2026-01-01"]);
  });
});

describe("mergeMachines", () => {
  it("adds up computers and leaves no holes between dates", () => {
    const merged = mergeMachines([[day("2026-01-01", 1.1), day("2026-01-04", 2)], [day("2026-01-01", 2.2)]]);
    expect(merged.map((d) => [d.date, d.count])).toEqual([
      ["2026-01-01", 3.3], ["2026-01-02", 0], ["2026-01-03", 0], ["2026-01-04", 2],
    ]);
  });

  it("accepts no data at all", () => expect(mergeMachines([])).toEqual([]));
});

describe("sharedDays", () => {
  it("only counts days with exactly the same usage", () => {
    const a = [day("2026-01-01", 1), day("2026-01-02", 2), day("2026-01-03", 0)];
    expect(sharedDays(a, [day("2026-01-01", 1), day("2026-01-02", 3), day("2026-01-03", 0)])).toBe(1);
  });
});
