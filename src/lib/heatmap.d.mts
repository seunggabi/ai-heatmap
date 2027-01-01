export interface Activity {
  date: string;
  count: number;
  level: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cacheHitRate?: number;
  modelBreakdowns?: { model: string; cost: number }[];
}

export interface Summary {
  total: number;
  dailyAvg: number;
  weeklyAvg: number;
  peak: { count: number; date: string };
  activeDays: number;
  weekdayAvgs: number[];
  maxWeekdayAvg: number;
  years: string | undefined;
}

export const THEMES: Record<string, string[]>;
export const DAY_NAMES: string[];
export function dayName(date: string): string;
export function formatUSD(n: number): string;
export function inRange(days: Activity[], start?: string | null, end?: string | null, last?: string | number | null): Activity[];
export function pagePeriod(
  query: URLSearchParams,
  config: { start?: string | null; end?: string | null; days?: number | string | null },
): { start?: string; end?: string; days?: number | string };
export function summarize(days: Activity[]): Summary;
export function renderHeatmap(days: Activity[], options?: Record<string, unknown>): string;
