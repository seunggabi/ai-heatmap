import { execSync } from "node:child_process";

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

export function collectDaily({ since, until, log = () => {} } = {}) {
  for (const day of [since, until]) {
    if (day && !/^[\d-]+$/.test(day)) throw new Error(`Invalid date "${day}": use YYYYMMDD.`);
  }
  // A string command, because npx is a .cmd shim on Windows and needs a shell.
  let cmd = "npx --yes ccusage@latest daily --json";
  if (since) cmd += ` --since ${since}`;
  if (until) cmd += ` --until ${until}`;
  log(`Running: ${cmd}`);
  try {
    return parseDaily(
      execSync(cmd, {
        encoding: "utf-8",
        timeout: 300_000,
        maxBuffer: 256 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      }),
    );
  } catch (err) {
    if (err.code === "ETIMEDOUT" || err.signal === "SIGTERM") {
      throw new Error(`ccusage timed out after 5 minutes. Try running it yourself: ${cmd}`);
    }
    if (err.stderr) throw new Error(`ccusage failed: ${err.stderr.trim() || err.message}`);
    throw err;
  }
}
