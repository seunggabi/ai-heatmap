import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";

const run = (cmd) =>
  execSync(cmd, { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true });

const attempt = (fn) => {
  try {
    return fn() || "";
  } catch {
    return "";
  }
};

const macSerial = () =>
  run("ioreg -rd1 -c IOPlatformExpertDevice").match(/"IOPlatformSerialNumber" = "([^"]+)"/)?.[1];

const hostname = () => os.hostname().replace(/[^a-zA-Z0-9_-]/g, "_");

// The default name up to 1.17: a serial number, a machine id or the hostname.
// Only used to find a file that this computer has already uploaded.
export function legacyName(platform = process.platform) {
  const id = attempt(() => {
    if (platform === "darwin") return macSerial();
    if (platform === "linux") return readFileSync("/etc/machine-id", "utf-8").trim().slice(0, 12);
    if (platform === "win32") {
      return run("wmic csproduct get UUID /value")
        .match(/UUID=([^\r\n]+)/)?.[1]
        ?.replace(/[^a-zA-Z0-9]/g, "")
        .slice(0, 12);
    }
  });
  return id || hostname();
}

// The heatmap repo is public, so the file name must not identify the computer.
// A short hash still gives the same computer the same name every time.
export function anonymousName(platform = process.platform) {
  const id = attempt(() => {
    if (platform === "darwin") return macSerial();
    if (platform === "linux") return readFileSync("/etc/machine-id", "utf-8").trim();
    if (platform === "win32") {
      return run('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid')
        .match(/MachineGuid\s+REG_SZ\s+(\S+)/)?.[1];
    }
  });
  const hash = createHash("sha256").update(`ai-heatmap:${id || os.hostname()}`).digest("hex");
  return `pc-${hash.slice(0, 8)}`;
}

export const machineFile = (name) => `data-${name}.json`;

/**
 * Pick the file this computer writes to. Two files for one computer would count
 * every day twice, so a computer that already has a file keeps it.
 */
export function pickMachineName({
  explicit,
  files,
  legacy = legacyName(),
  anonymous = anonymousName(),
}) {
  const uploaded = (name) => files.includes(machineFile(name));
  if (!explicit) return uploaded(legacy) ? legacy : anonymous;

  if (!/^[\w.-]+$/.test(explicit)) {
    throw new Error(`Invalid machine name "${explicit}": use letters, digits, ".", "_" and "-".`);
  }
  const other = [legacy, anonymous].find((name) => name !== explicit && uploaded(name));
  if (other && !uploaded(explicit)) {
    throw new Error(
      `This computer already uploads as ${machineFile(other)}, so ${machineFile(explicit)} would count ` +
        `its days twice. Leave out --name, or rename the file in the heatmap repo first.`,
    );
  }
  return explicit;
}
