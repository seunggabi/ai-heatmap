import { describe, expect, it, vi } from "vitest";
import { ensureLogin, missingGhMessage } from "../scripts/github.mjs";

const quiet = { log: () => {} };

describe("ensureLogin", () => {
  it("does nothing when gh is logged in", () => {
    const login = vi.fn();
    ensureLogin({ ...quiet, interactive: true, loggedIn: () => true, login });
    expect(login).not.toHaveBeenCalled();
  });

  it("starts the login and goes on once it worked", () => {
    let loggedIn = false;
    const login = vi.fn(() => (loggedIn = true));
    ensureLogin({ ...quiet, interactive: true, loggedIn: () => loggedIn, login });
    expect(login).toHaveBeenCalledOnce();
  });

  it("stops when the login was cancelled", () => {
    expect(() => ensureLogin({ ...quiet, interactive: true, loggedIn: () => false, login: () => {} })).toThrow(/did not finish/);
  });

  it("only says what to do when nobody can answer a prompt", () => {
    const login = vi.fn();
    expect(() => ensureLogin({ ...quiet, interactive: false, loggedIn: () => false, login })).toThrow(/gh auth login/);
    expect(login).not.toHaveBeenCalled();
  });
});

describe("missingGhMessage", () => {
  it.each([
    ["darwin", "", "brew install gh"],
    ["win32", "", "winget install --id GitHub.cli"],
    ["linux", "ID=ubuntu ID_LIKE=debian", "sudo apt install gh"],
    ["linux", "ID=fedora", "sudo dnf install gh"],
    ["linux", "ID=arch", "sudo pacman -S github-cli"],
    ["linux", "ID=other", "https://cli.github.com"],
  ])("shows the command for %s %s", (platform, linux, command) => {
    expect(missingGhMessage(platform, linux)).toContain(command);
  });
});
