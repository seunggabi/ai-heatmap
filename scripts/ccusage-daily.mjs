// ccusage renamed the day field from `date` to `period`. Accept both, and fail
// loudly on any other shape: a silent miss writes a whole year of zeros.
export function parseDaily(raw) {
  const { daily } = JSON.parse(raw);
  if (!Array.isArray(daily)) throw new Error("ccusage output has no `daily` array");
  return daily.map((d) => {
    const date = d.date ?? d.period;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) {
      throw new Error(`ccusage daily entry has no usable date (keys: ${Object.keys(d).join(", ")})`);
    }
    return { ...d, date };
  });
}
