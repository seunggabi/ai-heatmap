import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ActivityCalendar } from "react-activity-calendar";
import { Tooltip as ReactTooltip } from "react-tooltip";
import "react-tooltip/dist/react-tooltip.css";
import { DAY_NAMES, THEMES, dayName, formatUSD, inRange, summarize, type Activity } from "./lib/heatmap.mjs";

interface StatsConfig {
  dailyAvg: boolean;
  weeklyAvg: boolean;
  peak: boolean;
  activeDays: boolean;
}

interface HeatmapConfig {
  colorScheme?: string;
  theme?: string;
  blockSize?: number;
  blockMargin?: number;
  blockRadius?: number;
  bg?: string;
  textColor?: string;
  start?: string;
  end?: string;
  days?: number | string;
  stats?: boolean | StatsConfig;
  weekday?: boolean;
}

interface AppOptions {
  blockSize: number;
  blockMargin: number;
  blockRadius: number;
  fontSize: number;
  hideColorLegend: boolean;
  hideMonthLabels: boolean;
  hideTotalCount: boolean;
  showWeekdayLabels: boolean;
  weekStart: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  colorScheme: "light" | "dark";
  theme: string;
  bg: string;
  textColor: string;
  stats: StatsConfig;
  weekday: boolean;
}

const DEFAULT_OPTIONS: AppOptions = {
  blockSize: 16,
  blockMargin: 4,
  blockRadius: 3,
  fontSize: 12,
  hideColorLegend: false,
  hideMonthLabels: false,
  hideTotalCount: false,
  showWeekdayLabels: true,
  weekStart: 0,
  colorScheme: "light",
  theme: "",
  bg: "",
  textColor: "",
  stats: { dailyAvg: true, weeklyAvg: true, peak: true, activeDays: true },
  weekday: true,
};

function parseOptions(config: HeatmapConfig = {}): AppOptions {
  const params = new URLSearchParams(window.location.search);

  // Merge config defaults
  const opts: AppOptions = {
    ...DEFAULT_OPTIONS,
    ...(config.blockSize != null && { blockSize: config.blockSize }),
    ...(config.blockMargin != null && { blockMargin: config.blockMargin }),
    ...(config.blockRadius != null && { blockRadius: config.blockRadius }),
    ...((config.colorScheme === "light" || config.colorScheme === "dark") && { colorScheme: config.colorScheme }),
    ...(config.theme && { theme: config.theme }),
    ...(config.bg && { bg: config.bg }),
    ...(config.textColor && { textColor: config.textColor }),
    ...(config.weekday != null && { weekday: config.weekday }),
  };

  // Stats config
  if (config.stats != null) {
    if (typeof config.stats === "boolean") {
      const v = config.stats;
      opts.stats = { dailyAvg: v, weeklyAvg: v, peak: v, activeDays: v };
    } else {
      opts.stats = { ...DEFAULT_OPTIONS.stats, ...config.stats };
    }
  }

  // Query string overrides
  const bool = (key: string) => {
    const v = params.get(key);
    if (v !== null) return v === "true" || v === "1";
    return undefined;
  };
  const num = (key: string) => {
    const v = params.get(key);
    if (v !== null && !isNaN(Number(v))) return Number(v);
    return undefined;
  };

  const bs = num("blockSize"); if (bs != null) opts.blockSize = bs;
  const bm = num("blockMargin"); if (bm != null) opts.blockMargin = bm;
  const br = num("blockRadius"); if (br != null) opts.blockRadius = br;
  const fs = num("fontSize"); if (fs != null) opts.fontSize = fs;
  const ws = num("weekStart"); if (ws != null) opts.weekStart = ws as AppOptions["weekStart"];

  const hcl = bool("hideColorLegend"); if (hcl != null) opts.hideColorLegend = hcl;
  const hml = bool("hideMonthLabels"); if (hml != null) opts.hideMonthLabels = hml;
  const htc = bool("hideTotalCount"); if (htc != null) opts.hideTotalCount = htc;
  const swl = bool("showWeekdayLabels"); if (swl != null) opts.showWeekdayLabels = swl;

  const cs = params.get("colorScheme");
  if (cs === "light" || cs === "dark") opts.colorScheme = cs;

  const th = params.get("theme");
  if (th) opts.theme = th;

  const bg = params.get("bg");
  if (bg) opts.bg = bg;

  const tc = params.get("textColor");
  if (tc) opts.textColor = tc;

  // Stats query string: stats=false disables all, or individual: dailyAvg=false
  const statsParam = bool("stats");
  if (statsParam === false) {
    opts.stats = { dailyAvg: false, weeklyAvg: false, peak: false, activeDays: false };
  } else {
    const da = bool("dailyAvg"); if (da != null) opts.stats.dailyAvg = da;
    const wa = bool("weeklyAvg"); if (wa != null) opts.stats.weeklyAvg = wa;
    const pk = bool("peak"); if (pk != null) opts.stats.peak = pk;
    const ad = bool("activeDays"); if (ad != null) opts.stats.activeDays = ad;
  }

  const wd = bool("weekday");
  if (wd != null) opts.weekday = wd;

  return opts;
}

function shortModel(name: string) {
  return name
    .replace("claude-", "")
    .replace(/-\d{8}$/, "")
    .replace(/-preview$/, "");
}

const formatTokens = (n: number) => n.toLocaleString("en-US");

export default function App() {
  const [data, setData] = useState<Activity[] | null>(null);
  const [config, setConfig] = useState<HeatmapConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const calendarRef = useRef<HTMLElement>(null);

  const params = new URLSearchParams(window.location.search);
  const options = parseOptions(config ?? {});

  useEffect(() => {
    fetch("./data.json")
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status}`);
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(`Failed to load data.json: ${e.message}`));

    fetch("./heatmap.config.json")
      .then((r) => r.ok ? r.json() : null)
      .catch(() => null)
      .then((loaded: HeatmapConfig | null) => setConfig(loaded ?? {}));
  }, []);

  const ready = data !== null && config !== null;

  // The calendar adds the width of its weekday labels in its own first effect.
  // This state is set in the same batch, so the layout effect below sees the final width.
  useEffect(() => {
    if (ready) setMounted(true);
  }, [ready]);

  useLayoutEffect(() => {
    const grid = calendarRef.current?.querySelector<HTMLElement>(".react-activity-calendar__scroll-container");
    if (!mounted || !grid) return;
    const update = () => {
      const overflows = grid.scrollWidth > grid.clientWidth;
      if (overflows === grid.hasAttribute("tabindex")) return;
      if (overflows) {
        grid.setAttribute("tabindex", "0");
        grid.setAttribute("role", "region");
        grid.setAttribute("aria-label", "Daily cost heatmap, scrollable");
        grid.scrollLeft = grid.scrollWidth;
      } else {
        for (const name of ["tabindex", "role", "aria-label"]) grid.removeAttribute(name);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [mounted]);

  const containerStyle = {
    ...(options.bg && { background: options.bg }),
    ...(options.textColor && { color: options.textColor, "--peak": options.textColor }),
  } as React.CSSProperties;

  const page = (children: ReactNode) => (
    <div className="container" data-color-scheme={options.colorScheme} style={containerStyle}>
      <main className="content">{children}</main>
      <ReactTooltip id="heatmap-tooltip" />
    </div>
  );

  if (error) {
    return page(
      <>
        <p className="error">{error}</p>
        <p>
          Run <code>npm run update</code> to create data.json
        </p>
      </>,
    );
  }

  if (!data || !config) return page(<p>Loading...</p>);

  // A query value wins over the config. Empty text counts as not set, 0 does not.
  const pick = <K extends "start" | "end" | "days">(key: K) =>
    [params.get(key), config[key]].find((v) => v != null && v !== "");
  const start = pick("start") as string | undefined;
  const end = pick("end") as string | undefined;
  const days = pick("days") ?? (start == null && end == null ? 364 : null);

  const filtered = inRange(data, start, end, days);
  const isEmpty = filtered.length === 0;
  const stats = summarize(filtered);
  const { weekdayAvgs, maxWeekdayAvg } = stats;

  // Resolve theme colors
  const effectiveTheme = options.theme || options.colorScheme;
  const themeColors = THEMES[effectiveTheme] || THEMES[options.colorScheme];

  const hasStats = options.stats.dailyAvg || options.stats.weeklyAvg || options.stats.peak || options.stats.activeDays;

  return page(
    <>
      <header className="header">
        <h1>AI Usage Heatmap</h1>
        {!isEmpty && (
          <p className="period">{filtered[0].date} – {filtered[filtered.length - 1].date}</p>
        )}
      </header>

      {isEmpty && <p>No data for this period.</p>}

      {!isEmpty && !options.hideTotalCount && (
        <div className="total">
          <span className="stat-label">Total Cost</span>
          <span className="total-value">{formatUSD(stats.total)}</span>
        </div>
      )}

      {!isEmpty && (
        <ActivityCalendar
          ref={calendarRef}
          data={filtered}
          blockSize={options.blockSize}
          blockMargin={options.blockMargin}
          blockRadius={options.blockRadius}
          fontSize={options.fontSize}
          showColorLegend={!options.hideColorLegend}
          showMonthLabels={!options.hideMonthLabels}
          showTotalCount={false}
          showWeekdayLabels={options.showWeekdayLabels}
          weekStart={options.weekStart}
          colorScheme={options.colorScheme}
          theme={{
            light: themeColors,
            dark: options.colorScheme === "dark" ? themeColors : THEMES.dark,
          }}
          renderBlock={(block, activity) => {
            const a = activity as Activity;
            if (a.count === 0) return block;
            const lines = [
              `<strong>${a.date} (${dayName(a.date).toUpperCase()})</strong>`,
              `Cost: ${formatUSD(a.count)}`,
              a.inputTokens != null ? `In: ${formatTokens(a.inputTokens)} / Out: ${formatTokens(a.outputTokens ?? 0)}` : "",
              a.totalTokens ? `Total: ${formatTokens(a.totalTokens)}` : "",
              a.cacheHitRate != null ? `Cache hit: ${a.cacheHitRate}%` : "",
              ...(a.modelBreakdowns?.map((m) =>
                `${shortModel(m.model)}: ${formatUSD(m.cost)}`
              ) ?? []),
            ].filter(Boolean);
            return (
              <g data-tooltip-id="heatmap-tooltip" data-tooltip-html={lines.join("<br/>")}>
                {block}
              </g>
            );
          }}
        />
      )}

      {hasStats && stats.activeDays > 0 && (
        <div className="stats">
          {options.stats.peak && (
            <div className="stat-item">
              <span className="stat-label">Peak ({stats.peak.date})</span>
              <span className="stat-value stat-peak">{formatUSD(stats.peak.count)}</span>
            </div>
          )}
          {options.stats.dailyAvg && (
            <div className="stat-item">
              <span className="stat-label">Daily Avg</span>
              <span className="stat-value">{formatUSD(stats.dailyAvg)}</span>
            </div>
          )}
          {options.stats.weeklyAvg && (
            <div className="stat-item">
              <span className="stat-label">Weekly Avg</span>
              <span className="stat-value">{formatUSD(stats.weeklyAvg)}</span>
            </div>
          )}
          {options.stats.activeDays && (
            <div className="stat-item">
              <span className="stat-label">Active Days</span>
              <span className="stat-value">{stats.activeDays}</span>
            </div>
          )}
        </div>
      )}

      {options.weekday && maxWeekdayAvg > 0 && (
        <div className="weekday-chart">
          <h2>Average by Weekday</h2>
          <div className="weekday-bars">
            {weekdayAvgs.map((avg, i) => (
              <div key={i} className="weekday-bar-item">
                <span className="weekday-label">{DAY_NAMES[i]}</span>
                <div className="weekday-bar-wrapper">
                  <div
                    className="weekday-bar"
                    style={{
                      "--ratio": `${(avg / maxWeekdayAvg) * 100}%`,
                      backgroundColor: themeColors[Math.min(4, Math.ceil((avg / maxWeekdayAvg) * 4))],
                    } as React.CSSProperties}
                  />
                </div>
                <span className="weekday-value">{formatUSD(avg)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {params.toString() !== "" && (
        <details className="params-help">
          <summary>Query Parameters</summary>
          <table>
            <thead>
              <tr><th>Param</th><th>Default</th><th>Description</th></tr>
            </thead>
            <tbody>
              <tr><td>colorScheme</td><td>light</td><td>light / dark</td></tr>
              <tr><td>theme</td><td>-</td><td>light / dark / blue / orange / pink</td></tr>
              <tr><td>blockSize</td><td>16</td><td>Block pixel size</td></tr>
              <tr><td>blockMargin</td><td>4</td><td>Gap between blocks</td></tr>
              <tr><td>blockRadius</td><td>3</td><td>Block border radius</td></tr>
              <tr><td>fontSize</td><td>12</td><td>Label font size</td></tr>
              <tr><td>bg</td><td>-</td><td>Background color</td></tr>
              <tr><td>textColor</td><td>-</td><td>Text color</td></tr>
              <tr><td>stats</td><td>true</td><td>Show/hide all stats</td></tr>
              <tr><td>dailyAvg</td><td>true</td><td>Show daily average</td></tr>
              <tr><td>weeklyAvg</td><td>true</td><td>Show weekly average</td></tr>
              <tr><td>peak</td><td>true</td><td>Show peak day</td></tr>
              <tr><td>activeDays</td><td>true</td><td>Show active days count</td></tr>
              <tr><td>weekday</td><td>true</td><td>Show weekday average chart</td></tr>
              <tr><td>start</td><td>-</td><td>Start date (YYYY-MM-DD)</td></tr>
              <tr><td>end</td><td>-</td><td>End date (YYYY-MM-DD)</td></tr>
              <tr><td>days</td><td>364</td><td>Only the last N days. The default of 364 applies only when start, end and days are all unset. days=0 removes the limit</td></tr>
            </tbody>
          </table>
        </details>
      )}
    </>,
  );
}
