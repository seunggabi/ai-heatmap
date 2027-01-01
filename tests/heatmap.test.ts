import { describe, it, expect } from "vitest";
import { formatUSD, inRange, pagePeriod, renderHeatmap, summarize, type Activity } from "../src/lib/heatmap.mjs";

function makeActivity(
  date: string,
  count: number,
  level = 0,
  extras?: Partial<Activity>,
): Activity {
  return { date, count, level, ...extras };
}

function makeSampleData(): Activity[] {
  return [
    makeActivity("2026-01-05", 10, 1, {
      inputTokens: 1000,
      outputTokens: 500,
      totalTokens: 1500,
    }),
    makeActivity("2026-01-06", 0, 0),
    makeActivity("2026-01-07", 25, 2, {
      inputTokens: 2000,
      outputTokens: 1000,
      totalTokens: 3000,
      cacheHitRate: 45,
    }),
    makeActivity("2026-01-08", 50, 4, {
      inputTokens: 5000,
      outputTokens: 2500,
      totalTokens: 7500,
      modelBreakdowns: [
        { model: "claude-3-sonnet", cost: 30 },
        { model: "claude-3-haiku", cost: 20 },
      ],
    }),
  ];
}

describe("renderHeatmap", () => {
  it("should return a valid SVG string", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("<svg xmlns=");
    expect(svg).toContain("</svg>");
  });

  it("should contain rect elements for each day", () => {
    const data = makeSampleData();
    const svg = renderHeatmap(data);
    const rectCount = (svg.match(/<rect x="/g) || []).length;
    // data rects + background rect + legend rects (5) + weekday bar rects
    expect(rectCount).toBeGreaterThanOrEqual(data.length);
  });

  it("should use dark theme colors", () => {
    const svg = renderHeatmap(makeSampleData(), {
      colorScheme: "dark",
    });
    expect(svg).toContain("#0d1117"); // dark background
    expect(svg).toContain("#c9d1d9"); // dark text color
  });

  it("should use custom theme colors", () => {
    const svg = renderHeatmap(makeSampleData(), {
      theme: "blue",
    });
    expect(svg).toContain("#73b3f3"); // blue theme color
  });

  it("should hide stats when stats=false", () => {
    const svg = renderHeatmap(makeSampleData(), { stats: false });
    expect(svg).not.toContain("Daily avg:");
    expect(svg).not.toContain("Weekly avg:");
    expect(svg).not.toContain("Peak:");
  });

  it("should hide weekday chart when weekday=false", () => {
    const svg = renderHeatmap(makeSampleData(), { weekday: false });
    expect(svg).not.toContain("Avg by weekday");
  });

  it("should include stats by default", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("Daily avg:");
    expect(svg).toContain("Weekly avg:");
    expect(svg).toContain("Peak:");
    expect(svg).toContain("Active:");
  });

  it("should include tooltip info for active days", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("Cost:");
    expect(svg).toContain("In:");
    expect(svg).toContain("Cache hit:");
  });

  it("should include model breakdowns in tooltip", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("claude-3-sonnet:");
    expect(svg).toContain("claude-3-haiku:");
  });

  it("should show No data for zero count days", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("No data");
  });

  it("should apply custom block size", () => {
    const svg = renderHeatmap(makeSampleData(), { blockSize: 20 });
    expect(svg).toContain('width="20"');
    expect(svg).toContain('height="20"');
  });

  it("should apply custom block radius", () => {
    const svg = renderHeatmap(makeSampleData(), { blockRadius: 5 });
    expect(svg).toContain('rx="5"');
  });

  it("should apply custom background color", () => {
    const svg = renderHeatmap(makeSampleData(), { bg: "#ff0000" });
    expect(svg).toContain('fill="#ff0000"');
  });

  it("should handle empty data", () => {
    const svg = renderHeatmap([]);
    expect(svg).toContain("<svg xmlns=");
    expect(svg).toContain("</svg>");
    expect(svg).toContain("$0.00");
  });

  it("should include month labels", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("Jan");
  });

  it("should include day labels", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("Mon");
    expect(svg).toContain("Wed");
    expect(svg).toContain("Fri");
  });

  it("should include legend", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("Less");
    expect(svg).toContain("More");
  });

  it("should include total cost in label", () => {
    const svg = renderHeatmap(makeSampleData());
    expect(svg).toContain("Total:");
    expect(svg).toContain("$85.00"); // 10 + 25 + 50
  });
});

describe("options", () => {
  const days = makeSampleData();

  it("reads a URL query and a config file the same way", () => {
    const query = { colorScheme: "dark", blockSize: "12", stats: "false", weekday: "false", start: "2026-01-06" };
    const config = { colorScheme: "dark", blockSize: 12, stats: false, weekday: false, start: "2026-01-06", end: "", theme: "", bg: "" };
    expect(renderHeatmap(days, query)).toBe(renderHeatmap(days, config));
    expect(renderHeatmap(days, query)).not.toContain("2026-01-05");
  });

  it("keeps the last days, counted back from the end of the range", () => {
    const shown = (options: Record<string, unknown>) =>
      [...renderHeatmap(days, options).matchAll(/<title>([\d-]+)/g)].map((m) => m[1]);
    const all = days.map((d) => d.date);
    expect(shown({ days: "2" })).toEqual(["2026-01-07", "2026-01-08"]);
    expect(shown({ days: 2, end: "2026-01-07" })).toEqual(["2026-01-06", "2026-01-07"]);
    for (const value of ["", "x", "0", "-1", "365"]) expect(shown({ days: value })).toEqual(all);
  });

  it("leaves room for the total next to the legend when there are few days", () => {
    const x = (label: string) => Number(renderHeatmap(days).match(new RegExp(`x="(\\d+)"[^>]*>${label}`))![1]);
    expect(x("Less") - x(".{0,4}Total")).toBeGreaterThan(260);
  });

  it("uses the default for an empty, invalid or unknown value", () => {
    const plain = renderHeatmap(days);
    expect(renderHeatmap(days, { blockSize: "", blockMargin: "x", theme: "constructor", bg: "" })).toBe(plain);
  });

  it("takes only colors as colors", () => {
    for (const value of ["#abc", "tomato", "rgb(1 2 3 / 50%)", "hsl(120, 50%, 50%)", "color(display-p3 1 0 0)"]) {
      expect(renderHeatmap(days, { bg: value, textColor: value }).split(value)).toHaveLength(4);
    }
    expect(renderHeatmap(days, { bg: "red " })).toBe(renderHeatmap(days, { bg: "red" }));
    for (const value of ["red}@import url(//evil.example)", "url(//evil.example)", "red;x:y", "red\n}"]) {
      expect(renderHeatmap(days, { bg: value, textColor: value })).toBe(renderHeatmap(days));
    }
  });

  it("does not let an option or a model name add markup", () => {
    const attack = '"/><script>alert(1)</script>';
    const data = [makeActivity(`2026-01-05${attack}`, 1, 1, { modelBreakdowns: [{ model: attack, cost: attack as never }] })];
    const svg = renderHeatmap(data, { bg: attack, textColor: `</style>${attack}`, colorScheme: attack, theme: attack, blockSize: attack });
    expect(svg).not.toContain("<script");
    expect(svg.match(/<\/style>/g)).toHaveLength(1);
  });
});

describe("period of the page", () => {
  // 400 days that end on 2026-12-31
  const days = Array.from({ length: 400 }, (_, i) =>
    makeActivity(new Date(Date.UTC(2026, 11, 31 - 399 + i)).toISOString().slice(0, 10), 1),
  );
  const shown = (query: string, config: Parameters<typeof pagePeriod>[1] = {}) => {
    const { start, end, days: last } = pagePeriod(new URLSearchParams(query), config);
    return inRange(days, start, end, last);
  };

  it("is the last 52 weeks when start, end and days are not set", () => {
    const unset = [shown(""), shown("utm_source=test"), shown("start=&end=&days=", { start: "", end: null, days: "" })];
    for (const list of unset) {
      expect(list).toHaveLength(364);
      expect(list.at(-1)?.date).toBe("2026-12-31");
    }
  });

  it("is everything with days=0, from the URL and from the config", () => {
    expect(shown("days=0")).toHaveLength(400);
    expect(shown("", { days: 0 })).toHaveLength(400);
    expect(shown("", { days: "0" })).toHaveLength(400);
  });

  it("does not add the 52 weeks to a start or an end", () => {
    const [first, last] = [days[0].date, days[399].date];
    expect(shown(`start=${first}`)).toHaveLength(400);
    expect(shown(`end=${last}`)).toHaveLength(400);
    expect(shown("", { start: first })).toHaveLength(400);
    expect(shown("", { end: last })).toHaveLength(400);
  });

  it("takes each value from the URL first, then from the config", () => {
    expect(shown("days=0", { days: 90 })).toHaveLength(400);
    expect(shown("days=30", { days: 90 })).toHaveLength(30);
    expect(shown("days=", { days: 90 })).toHaveLength(90);
    expect(shown("days=7", { end: "2026-12-30" }).at(-1)?.date).toBe("2026-12-30");
  });

  it("shows short data as it is, and nothing outside of it", () => {
    const { days: last } = pagePeriod(new URLSearchParams(), {});
    expect(inRange(days.slice(0, 10), undefined, undefined, last)).toHaveLength(10);
    expect(shown("start=2027-01-01")).toEqual([]);
  });
});

describe("summarize", () => {
  it("averages only days and weeks with usage", () => {
    const days = [
      makeActivity("2026-01-04", 10), // Sunday
      makeActivity("2026-01-05", 0),
      makeActivity("2026-01-11", 0), // a week without usage
      makeActivity("2026-01-18", 20), // Sunday
      makeActivity("2026-01-19", 6),
    ];
    expect(summarize(days)).toMatchObject({
      total: 36, dailyAvg: 12, weeklyAvg: 18, activeDays: 3, years: "2026",
      peak: { date: "2026-01-18", count: 20 },
      weekdayAvgs: [15, 6, 0, 0, 0, 0, 0], maxWeekdayAvg: 15,
    });
  });

  it("handles no days and several years", () => {
    expect(summarize([])).toMatchObject({ total: 0, dailyAvg: 0, weeklyAvg: 0, activeDays: 0, peak: { date: "-" } });
    expect(summarize([makeActivity("2025-12-31", 1), makeActivity("2026-01-01", 1)]).years).toBe("2025~2026");
  });

  it("keeps the weekday in every time zone", () => {
    const zone = process.env.TZ;
    try {
      for (process.env.TZ of ["America/Los_Angeles", "Asia/Seoul"]) {
        expect(summarize([makeActivity("2026-01-04", 1)]).weekdayAvgs[0]).toBe(1);
        expect(renderHeatmap([makeActivity("2026-01-04", 1)])).toContain("2026-01-04 (Sun)");
      }
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });
});

it("formats dollars", () => {
  expect(formatUSD(0)).toBe("$0.00");
  expect(formatUSD(1234.567)).toBe("$1,234.57");
});
