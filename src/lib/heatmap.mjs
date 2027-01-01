// Everything about drawing the heatmap: options, colors, statistics and the SVG.
// Plain JavaScript, because it runs unbuilt in `npx ai-heatmap generate-svg`, and also in
// the Vercel function, the Vite dev server and the web page.
// Dates are plain days, so weekdays are read in UTC. Local time would shift them by one in America.

export const THEMES = {
  light: ["#ebedf0", "#c6e48b", "#7bc96f", "#239a3b", "#196127"],
  dark: ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"],
  blue: ["#ebedf0", "#c0ddf9", "#73b3f3", "#3886e1", "#1b4f91"],
  orange: ["#ebedf0", "#ffdf80", "#ffa742", "#e87d2f", "#ac5219"],
  pink: ["#ebedf0", "#ffc0cb", "#ff69b4", "#ff1493", "#c71585"],
};
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PAD = 16;
const LABEL_W = 36;
const HEADER_H = 24;

export const dayName = (date) => DAY_NAMES[new Date(date).getUTCDay()];

export const formatUSD = (n) =>
  `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** `last` keeps only the newest days. The data has one entry per day, also for days without usage. */
export const inRange = (days, start, end, last) =>
  days.filter((d) => (!start || d.date >= start) && (!end || d.date <= end)).slice(last > 0 ? -last : 0);

/**
 * The period of the web page. A URL value wins over the config. Empty text counts as not set,
 * 0 does not. Without any of the three, the page shows the last 52 weeks.
 */
export function pagePeriod(query, config) {
  const [start, end, days] = ["start", "end", "days"].map((key) =>
    [query.get(key), config[key]].find((v) => v != null && v !== ""),
  );
  return { start, end, days: days ?? (start == null && end == null ? 364 : undefined) };
}

function groupByWeeks(days) {
  const weeks = [];
  for (const d of days) {
    if (!weeks.length || new Date(d.date).getUTCDay() === 0) weeks.push([]);
    weeks.at(-1).push(d);
  }
  return weeks;
}

/** The numbers shown next to the heatmap. Averages leave out days and weeks without usage. */
export function summarize(days) {
  const sum = (list) => list.reduce((s, d) => s + d.count, 0);
  const average = (list) => (list.length ? list.reduce((s, n) => s + n, 0) / list.length : 0);
  const active = days.filter((d) => d.count > 0);
  const weekdayAvgs = DAY_NAMES.map((name) => average(active.filter((d) => dayName(d.date) === name).map((d) => d.count)));
  const first = days[0]?.date.slice(0, 4);
  const last = days.at(-1)?.date.slice(0, 4);
  return {
    total: sum(days),
    dailyAvg: average(active.map((d) => d.count)),
    weeklyAvg: average(groupByWeeks(days).map(sum).filter((t) => t > 0)),
    peak: active.reduce((max, d) => (d.count > max.count ? d : max), { count: 0, date: "-" }),
    activeDays: active.length,
    weekdayAvgs,
    maxWeekdayAvg: Math.max(...weekdayAvgs),
    years: first === last ? first : `${first}~${last}`,
  };
}

// Options also come from the address of a public image, so none may add markup or CSS to it.
const COLOR = /^(#[\da-f]{3,8}|[a-z]+|(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([\w\s.,%/+-]*\))$/i;
const escape = (text) =>
  String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * The heatmap as an SVG. `options` can be a heatmap.config.json or a URL query as it is:
 * text is converted, and an empty or invalid value means the default.
 */
export function renderHeatmap(days, options = {}) {
  const option = (key) => (Array.isArray(options[key]) ? options[key][0] : options[key]);
  const number = (key, fallback) => {
    const value = option(key);
    return value == null || value === "" || Number.isNaN(Number(value)) ? fallback : Number(value);
  };
  const color = (key, fallback) => {
    const value = String(option(key) ?? "").trim();
    return COLOR.test(value) ? value : fallback;
  };
  const enabled = (key) => option(key) !== false && option(key) !== "false";

  const data = inRange(days, option("start"), option("end"), option("days"));
  const BLOCK = number("blockSize", 16);
  const GAP = number("blockMargin", 4);
  const RADIUS = number("blockRadius", 3);

  const scheme = option("colorScheme") || "light";
  const theme = option("theme") || scheme;
  const colors = Object.hasOwn(THEMES, theme) ? THEMES[theme] : THEMES.light;
  const bgColor = color("bg", scheme === "dark" ? "#0d1117" : "transparent");
  const txtColor = color("textColor", scheme === "dark" ? "#c9d1d9" : "#24292f");
  const subColor = scheme === "dark" ? "#8b949e" : "#666";

  const showStats = enabled("stats");
  const showWeekday = enabled("weekday");

  // Group by weeks
  const weeks = groupByWeeks(data);

  const cols = weeks.length;
  // A few weeks are narrower than the line below them, with the total and the legend.
  const svgW = Math.max(PAD * 2 + LABEL_W + cols * (BLOCK + GAP) + GAP, 400 + 5 * (BLOCK + GAP));
  const svgH = PAD * 2 + HEADER_H + 7 * (BLOCK + GAP) + GAP + 36;

  // Month labels
  const monthLabels = [];
  let prevMonth = -1;
  for (let w = 0; w < weeks.length; w++) {
    const month = new Date(weeks[w][0].date).getUTCMonth();
    if (month !== prevMonth) {
      monthLabels.push({
        x: PAD + LABEL_W + w * (BLOCK + GAP),
        label: MONTHS[month],
      });
      prevMonth = month;
    }
  }

  // Rects with tooltips
  const rects = [];
  for (let w = 0; w < weeks.length; w++) {
    for (const d of weeks[w]) {
      const dow = new Date(d.date).getUTCDay();
      const x = PAD + LABEL_W + w * (BLOCK + GAP);
      const y = PAD + HEADER_H + dow * (BLOCK + GAP);
      const color = colors[d.level] ?? colors[0];

      const lines = [d.date + ` (${DAY_NAMES[dow]})`];
      if (d.count > 0) {
        lines.push(`Cost: ${formatUSD(d.count)}`);
        if (d.inputTokens != null) {
          lines.push(
            `In: ${d.inputTokens.toLocaleString()} / Out: ${(d.outputTokens ?? 0).toLocaleString()}`,
          );
        }
        if (d.totalTokens) lines.push(`Total: ${d.totalTokens.toLocaleString()}`);
        if (d.cacheHitRate != null) lines.push(`Cache hit: ${d.cacheHitRate}%`);
        if (d.modelBreakdowns?.length) {
          for (const m of d.modelBreakdowns) {
            lines.push(`${m.model}: ${formatUSD(m.cost)}`);
          }
        }
      } else {
        lines.push("No data");
      }
      const title = lines.map(escape).join("&#10;");
      rects.push(
        `<rect x="${x}" y="${y}" width="${BLOCK}" height="${BLOCK}" rx="${RADIUS}" fill="${color}"><title>${title}</title></rect>`,
      );
    }
  }

  // Legend
  const legendX = svgW - PAD - 5 * (BLOCK + GAP) - 60;
  const legendY = PAD + HEADER_H + 7 * (BLOCK + GAP) + 10;
  const legendRects = colors
    .map(
      (c, i) =>
        `<rect x="${legendX + 40 + i * (BLOCK + GAP)}" y="${legendY}" width="${BLOCK}" height="${BLOCK}" rx="${RADIUS}" fill="${c}"/>`,
    )
    .join("\n");

  // Stats
  const stats = summarize(data);
  const { weekdayAvgs, maxWeekdayAvg } = stats;

  // Extra height
  const STATS_H = showStats ? 50 : 0;
  const WEEKDAY_H = showWeekday ? 180 : 0;
  const totalH = svgH + STATS_H + WEEKDAY_H;

  // Stats section Y
  const statsY = legendY + BLOCK + 20;
  const weekdayY = statsY + (showStats ? 50 : 10);
  const BAR_W = svgW - PAD * 2 - 100;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${totalH}" viewBox="0 0 ${svgW} ${totalH}">
<rect width="100%" height="100%" fill="${bgColor}" rx="6"/>
<style>text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;fill:${txtColor}}.month{font-size:10px}.day{font-size:10px}.legend-label{font-size:10px;fill:${subColor}}.total{font-size:11px;font-weight:600}.stat{font-size:11px;fill:${subColor}}.stat-val{font-size:11px;font-weight:600;fill:${txtColor}}.bar-label{font-size:11px;fill:${subColor}}.bar-val{font-size:10px;fill:${subColor}}.section-title{font-size:12px;font-weight:600}</style>
${monthLabels.map((m) => `<text x="${m.x}" y="${PAD + 14}" class="month">${m.label}</text>`).join("\n")}
<text x="${PAD}" y="${PAD + HEADER_H + 1 * (BLOCK + GAP) + BLOCK - 2}" class="day">Mon</text>
<text x="${PAD}" y="${PAD + HEADER_H + 3 * (BLOCK + GAP) + BLOCK - 2}" class="day">Wed</text>
<text x="${PAD}" y="${PAD + HEADER_H + 5 * (BLOCK + GAP) + BLOCK - 2}" class="day">Fri</text>
${rects.join("\n")}
<text x="${legendX}" y="${legendY + BLOCK - 1}" class="legend-label">Less</text>
${legendRects}
<text x="${legendX + 40 + 5 * (BLOCK + GAP)}" y="${legendY + BLOCK - 1}" class="legend-label">More</text>
<text x="${PAD + LABEL_W}" y="${legendY + BLOCK - 1}" class="total">\uD83D\uDCB0 Total: ${formatUSD(stats.total)} across ${data.length} days (${stats.years})</text>
${showStats ? `
<line x1="${PAD}" y1="${statsY - 6}" x2="${svgW - PAD}" y2="${statsY - 6}" stroke="${scheme === "dark" ? "#30363d" : "#d0d7de"}" stroke-width="1"/>
<text x="${PAD}" y="${statsY + 12}" class="stat">Daily avg: <tspan class="stat-val">${formatUSD(stats.dailyAvg)}</tspan></text>
<text x="${PAD + 200}" y="${statsY + 12}" class="stat">Weekly avg: <tspan class="stat-val">${formatUSD(stats.weeklyAvg)}</tspan></text>
<text x="${PAD}" y="${statsY + 30}" class="stat">Peak: <tspan class="stat-val">${formatUSD(stats.peak.count)}</tspan> (${escape(stats.peak.date)})</text>
<text x="${PAD + 200}" y="${statsY + 30}" class="stat">Active: <tspan class="stat-val">${stats.activeDays}</tspan> / ${data.length} days</text>
` : ""}
${showWeekday ? `
<text x="${PAD}" y="${weekdayY}" class="section-title">Avg by weekday</text>
${DAY_NAMES.map((name, i) => {
  const barY = weekdayY + 14 + i * 22;
  const barLen = maxWeekdayAvg > 0 ? (weekdayAvgs[i] / maxWeekdayAvg) * BAR_W : 0;
  const barColor = colors[Math.min(4, Math.ceil((weekdayAvgs[i] / (maxWeekdayAvg || 1)) * 4))];
  return `<text x="${PAD}" y="${barY + 12}" class="bar-label">${name}</text>` +
    `<rect x="${PAD + 36}" y="${barY + 2}" width="${barLen}" height="14" rx="3" fill="${barColor}" opacity="0.85"/>` +
    `<text x="${PAD + 42 + barLen}" y="${barY + 13}" class="bar-val">${formatUSD(weekdayAvgs[i])}</text>`;
}).join("\n")}
` : ""}
</svg>`;
}
