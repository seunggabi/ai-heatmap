// Pure data steps: ccusage days -> one computer's file -> the merged data.json.

const cents = (n) => Math.round(n * 100) / 100;

export function toLevel(cost, max) {
  if (cost === 0 || max === 0) return 0;
  const ratio = cost / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

function withLevels(days) {
  const max = days.reduce((m, d) => Math.max(m, d.count), 0);
  return days.map((d) => ({ ...d, level: toLevel(d.count, max) }));
}

const localDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function sumSameDates(daily) {
  const byDate = new Map();
  for (const d of daily) {
    const sum = byDate.get(d.date);
    if (!sum) {
      byDate.set(d.date, { ...d });
      continue;
    }
    for (const key of [
      "totalCost", "inputTokens", "outputTokens", "totalTokens", "cacheReadTokens", "cacheCreationTokens",
    ]) {
      sum[key] = (sum[key] ?? 0) + (d[key] ?? 0);
    }
    sum.modelsUsed = [...new Set([...(sum.modelsUsed ?? []), ...(d.modelsUsed ?? [])])];
    const costs = new Map((sum.modelBreakdowns ?? []).map((m) => [m.modelName, m.cost ?? 0]));
    for (const m of d.modelBreakdowns ?? []) {
      costs.set(m.modelName, (costs.get(m.modelName) ?? 0) + (m.cost ?? 0));
    }
    sum.modelBreakdowns = [...costs].map(([modelName, cost]) => ({ modelName, cost }));
  }
  return byDate;
}

/** The last 365 days of one computer, with zeros for days without usage. */
export function buildActivities(daily, today = new Date()) {
  const byDate = sumSameDates(daily);
  const days = [];
  for (let i = 364; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const date = localDate(d);
    const entry = byDate.get(date);
    if (!entry) {
      days.push({ date, count: 0, level: 0 });
      continue;
    }
    const cacheReadTokens = entry.cacheReadTokens ?? 0;
    const cacheCreationTokens = entry.cacheCreationTokens ?? 0;
    const cacheTotal = cacheCreationTokens + cacheReadTokens;
    days.push({
      date,
      count: cents(entry.totalCost ?? 0),
      level: 0,
      inputTokens: entry.inputTokens,
      outputTokens: entry.outputTokens,
      totalTokens: entry.totalTokens,
      cacheReadTokens,
      cacheCreationTokens,
      cacheHitRate: cacheTotal > 0 ? Math.round((cacheReadTokens / cacheTotal) * 100) : 0,
      modelsUsed: entry.modelsUsed ?? [],
      modelBreakdowns: (entry.modelBreakdowns ?? []).map((m) => ({
        model: m.modelName,
        cost: cents(m.cost ?? 0),
      })),
    });
  }
  return withLevels(days);
}

/**
 * Claude Code deletes old transcripts, so a later run can see less of a past day
 * than an earlier one did. Keep whichever version of the day has the higher cost.
 */
export function keepHighest(previous, next) {
  const byDate = new Map(previous.map((d) => [d.date, d]));
  for (const d of next) {
    const old = byDate.get(d.date);
    if (!old || d.count >= old.count) byDate.set(d.date, d);
  }
  return withLevels([...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)));
}

/** Days that two computers cannot share: same date and exactly the same token count. */
export function sharedDays(a, b) {
  const tokens = new Map(a.filter((d) => d.totalTokens > 0).map((d) => [d.date, d.totalTokens]));
  return b.filter((d) => d.totalTokens > 0 && tokens.get(d.date) === d.totalTokens).length;
}

/** Add up every computer's days into the data.json that the heatmap draws. */
export function mergeMachines(machines) {
  const byDate = new Map();
  for (const entry of machines.flat()) {
    if (!byDate.has(entry.date)) {
      byDate.set(entry.date, {
        count: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0,
        cacheReadTokens: 0, cacheCreationTokens: 0, modelsUsed: new Set(), models: new Map(),
      });
    }
    const sum = byDate.get(entry.date);
    sum.count = cents(sum.count + (entry.count ?? 0));
    for (const key of ["inputTokens", "outputTokens", "totalTokens", "cacheReadTokens", "cacheCreationTokens"]) {
      sum[key] += entry[key] ?? 0;
    }
    for (const model of entry.modelsUsed ?? []) sum.modelsUsed.add(model);
    for (const m of entry.modelBreakdowns ?? []) {
      sum.models.set(m.model, cents((sum.models.get(m.model) ?? 0) + m.cost));
    }
  }
  if (byDate.size === 0) return [];

  // The SVG lays days out by week, so the dates must have no holes.
  const dates = [...byDate.keys()].sort();
  const days = [];
  for (let t = Date.parse(dates[0]); t <= Date.parse(dates.at(-1)); t += 86_400_000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const sum = byDate.get(date);
    const day = { date, count: sum?.count ?? 0, level: 0 };
    if (sum?.inputTokens || sum?.outputTokens || sum?.totalTokens) {
      day.inputTokens = sum.inputTokens;
      day.outputTokens = sum.outputTokens;
      day.totalTokens = sum.totalTokens;
    }
    const cacheTotal = sum ? sum.cacheReadTokens + sum.cacheCreationTokens : 0;
    if (cacheTotal > 0) day.cacheHitRate = Math.round((sum.cacheReadTokens / cacheTotal) * 100);
    if (sum?.modelsUsed.size) day.modelsUsed = [...sum.modelsUsed];
    if (sum?.models.size) day.modelBreakdowns = [...sum.models].map(([model, cost]) => ({ model, cost }));
    days.push(day);
  }
  return withLevels(days);
}
