# AI Heatmap

[![npm version](https://img.shields.io/npm/v/ai-heatmap?color=cb3837&logo=npm)](https://www.npmjs.com/package/ai-heatmap)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](https://opensource.org/licenses/MIT)
[![GitHub Stars](https://img.shields.io/github/stars/seunggabi/ai-heatmap?style=social)](https://github.com/seunggabi/ai-heatmap/stargazers)
[![Node.js](https://img.shields.io/badge/Node.js-20-339933?logo=node.js)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript)](https://www.typescriptlang.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)](https://react.dev)

GitHub-style heatmap for your AI usage costs.
Powered by [ccusage](https://github.com/ryoppippi/ccusage) + [react-activity-calendar](https://github.com/grubersjoe/react-activity-calendar).

## One-line setup

Run this once on every computer you use Claude Code or Codex on, on macOS, Windows or Linux:

```bash
npx --yes --allow-git=root github:seunggabi/ai-heatmap hook install
```

- **First computer**: creates the public repo `{user}-ai-heatmap`, turns on its page, and connects this computer.
- **Every other computer**: run the same line. It finds the repo and only connects the computer.

Your usage is uploaded right away, and again each time a Claude Code or Codex session ends. All your computers add up in one heatmap at `https://{user}.github.io/{user}-ai-heatmap/`.

> The repo is public, so anyone can see your daily cost, token counts and model names. Prompts and code are never uploaded.

**Codex needs one more step**: open Codex, type `/hooks` and trust the new hook. Codex skips it until then.

It needs [Node.js](https://nodejs.org) 20 or later and [Git](https://git-scm.com). If you are not logged in to GitHub, it starts the login. If the GitHub CLI is missing, it shows the command that installs it.

npm 12 blocks packages from GitHub by default (`EALLOWGIT`). `--allow-git=root` allows only the one you name in the command.

For another repo name, add `--repo my-heatmap` on every computer. A full `owner/name` is never created, only used.

## Quick Start

```bash
curl -sS https://webi.sh/node | sh  # Node.js (includes npx)
curl -sS https://webi.sh/gh | sh    # GitHub CLI
gh auth login
```

```bash
# npx --yes ai-heatmap@latest delete
npx --yes clear-npx-cache && npx --yes ai-heatmap@latest init

USER=$(gh api user -q .login)
open "https://${USER}.github.io/${USER}-ai-heatmap/heatmap.svg"
```

```bash
npx --yes clear-npx-cache && npx --yes ai-heatmap@latest deploy

USER=$(gh api user -q .login)
open "https://${USER}-ai-heatmap.vercel.app/api/heatmap?colorScheme=dark"
```

## Preview

<!-- Replace seunggabi-ai-heatmap.vercel.app with your actual Vercel deployment URL -->
![AI Heatmap](https://seunggabi-ai-heatmap.vercel.app/api/heatmap?colorScheme=dark)

### Variations
```markdown
<!-- Dark mode with full stats -->
![](https://{user}-ai-heatmap.vercel.app/api/heatmap?colorScheme=dark)

<!-- Blue theme, heatmap + stats only -->
![](https://{user}-ai-heatmap.vercel.app/api/heatmap?theme=blue&weekday=false)

<!-- Heatmap only (clean embed) -->
![](https://{user}-ai-heatmap.vercel.app/api/heatmap?stats=false&weekday=false)

<!-- Last year, moves along by itself -->
![](https://{user}-ai-heatmap.vercel.app/api/heatmap?days=365)

<!-- Custom date range -->
![](https://{user}-ai-heatmap.vercel.app/api/heatmap?start=2026-01-01&end=2026-02-18)
```

## SVG API (Vercel Only)

Deploy this repo to Vercel for a dynamic SVG endpoint. This is Vercel-only — GitHub Pages does not support serverless API routes.

Embed it in any README:

```markdown
![AI Heatmap](https://{user}-ai-heatmap.vercel.app/api/heatmap)
```

The SVG is generated on each request from `public/data.json`, so you can control the output with query parameters.

### SVG API Options

| Parameter | Default | Description |
|-----------|---------|-------------|
| `colorScheme` | `light` | Color scheme: `light`, `dark` |
| `theme` | same as `colorScheme` | Theme override: `light`, `dark`, `blue`, `orange`, `pink` |
| `blockSize` | `16` | Size of each day block in pixels |
| `blockMargin` | `4` | Gap between blocks in pixels |
| `blockRadius` | `3` | Border radius of blocks in pixels |
| `bg` | auto | Background color (e.g. `%23ffffff`). Auto: transparent (light) / `#0d1117` (dark) |
| `textColor` | auto | Text color. Auto: `#24292f` (light) / `#c9d1d9` (dark) |
| `start` | - | Filter start date (`YYYY-MM-DD`) |
| `end` | - | Filter end date (`YYYY-MM-DD`) |
| `days` | - | Only the last N days, counted back from the newest day shown (`365` = last year) |
| `stats` | `true` | Show stats section (daily avg, weekly avg, peak, active days) |
| `weekday` | `true` | Show average-by-weekday bar chart |

### SVG API Examples

```
# Default light theme with all sections
/api/heatmap

# Dark theme
/api/heatmap?colorScheme=dark

# Pink theme, heatmap only
/api/heatmap?theme=pink&stats=false&weekday=false

# Custom block size
/api/heatmap?blockSize=12&blockMargin=3&blockRadius=2

# Last year, moves along by itself
/api/heatmap?days=365

# Date range filter
/api/heatmap?start=2026-01-01&end=2026-02-18
```

## GitHub Pages (Interactive + Static SVG)

The interactive version with tooltips is deployed via GitHub Pages. Tooltips show cost, tokens, cache hit rate, and per-model breakdown.

A static SVG (`heatmap.svg`) is also generated during build. You can embed it as an image:

```markdown
![AI Heatmap](https://{user}.github.io/{user}-ai-heatmap/heatmap.svg)
```

> Static SVG is pre-generated at build time. For real-time rendering, use the [Vercel SVG API](#svg-api-vercel-only).

### GitHub Pages Options

All options are controlled via query string:

```
https://{user}.github.io/{user}-ai-heatmap/?colorScheme=dark&blockSize=14
```

| Parameter | Default | Description |
|-----------|---------|-------------|
| `colorScheme` | `light` | Color scheme: `light`, `dark` |
| `blockSize` | `12` | Size of each day block in pixels |
| `blockMargin` | `3` | Gap between blocks in pixels |
| `blockRadius` | `2` | Border radius of blocks in pixels |
| `fontSize` | `12` | Font size in pixels |
| `hideColorLegend` | `false` | Hide the color legend |
| `hideMonthLabels` | `false` | Hide month labels |
| `hideTotalCount` | `false` | Hide total count label |
| `showWeekdayLabels` | `true` | Show weekday labels (Mon, Wed, Fri) |
| `weekStart` | `0` | First day of week (0 = Sunday, 1 = Monday) |
| `start` | - | Filter start date (`YYYY-MM-DD`) |
| `end` | - | Filter end date (`YYYY-MM-DD`) |
| `days` | - | Only the last N days, counted back from the newest day shown (`365` = last year) |

### Available Themes (SVG API)

| Theme | Colors |
|-------|--------|
| `light` | `#ebedf0` `#c6e48b` `#7bc96f` `#239a3b` `#196127` |
| `dark` | `#161b22` `#0e4429` `#006d32` `#26a641` `#39d353` |
| `blue` | `#ebedf0` `#c0ddf9` `#73b3f3` `#3886e1` `#1b4f91` |
| `orange` | `#ebedf0` `#ffdf80` `#ffa742` `#e87d2f` `#ac5219` |
| `pink` | `#ebedf0` `#ffc0cb` `#ff69b4` `#ff1493` `#c71585` |

## Configuration

```
https://{user}.github.io/{user}-ai-heatmap/heatmap.svg
```

Customize the static SVG output by editing `heatmap.config.json` in the project root:

```json
{
  "colorScheme": "dark",
  "theme": "",
  "blockSize": 16,
  "blockMargin": 4,
  "blockRadius": 3,
  "bg": "",
  "textColor": "",
  "start": "",
  "end": "",
  "days": "",
  "stats": true,
  "weekday": true
}
```

This config is used by `npm run generate:svg` to build `public/heatmap.svg`. Empty strings (`""`) use auto defaults.

For the Vercel dynamic API, use query parameters instead (they override config).

## Data Update

`ccusage` reads the usage logs of Claude Code, Codex and [other coding agents](https://ccusage.com) from your **local machine**, so data must be generated locally and pushed to the repo.

```bash
npx ai-heatmap update
```

### Update after every session

Run this once on each computer:

```bash
npx --yes --allow-git=root github:seunggabi/ai-heatmap hook install
```

It uploads once to check that everything works, then adds a `SessionEnd` hook to `~/.claude/settings.json` ([Claude Code](https://code.claude.com/docs/en/hooks#sessionend)) and `~/.codex/hooks.json` ([Codex](https://developers.openai.com/codex/hooks)), for whichever of the two you have. If you add the other one later, run it again. From then on the heatmap updates by itself when a session ends, so the computer does not have to stay on for a scheduled job.

- **No waiting**: the upload runs in a separate process. Claude Code and Codex close right away, and a failed upload never shows up there.
- **Few commits**: sessions that end close together become one upload, at most one every 10 minutes.
- **Catches up**: if an upload fails or the computer is turned off, the next session end uploads the missed days too.
- **Your settings**: other hooks stay as they are, and the previous file is backed up next to it.
- **No tokens in files**: uploads use your GitHub CLI login. With several accounts, that is the active one, and it needs push access to your heatmap repo.
- **PowerShell**: if it says that running scripts is disabled, type `npx.cmd` instead of `npx`.

```bash
npx --yes --allow-git=root github:seunggabi/ai-heatmap hook status      # last upload, last error
npx --yes --allow-git=root github:seunggabi/ai-heatmap hook uninstall
```

The hook runs a copy in `~/.ai-heatmap`, so run `hook install` again to move it to a new version. To change the timing, edit `settleSeconds` (20) or `intervalMinutes` (10) in `~/.ai-heatmap/config.json`.

Only usage in local logs is counted. Claude on the web and in the mobile or desktop chat app leaves none.

### Several computers

Each computer writes its own `public/data-{name}.json`, and `data.json` is the sum of all of them. A day that is already uploaded is never lowered, even after Claude Code has deleted the old logs.

The default name is a short anonymous id such as `pc-1a2b3c4d`. Up to 1.17 it was the serial number or machine id. A computer that already has such a file keeps using it, because a second file would count its days twice. To get rid of the old name, rename that file in your heatmap repo to `data-{new name}.json` and run `hook install --name {new name}`.

### Scheduled job

You can also run `update` from cron or a LaunchAgent. It needs `gh auth login` and a PATH that contains `npx` and `gh`:

```bash
0 0 * * * PATH=/usr/local/bin:$HOME/.local/bin:$PATH npx --yes ai-heatmap@latest update
```

## Upgrade

To use the latest version of ai-heatmap:

```bash
npx --yes clear-npx-cache && npx --yes ai-heatmap@latest update
```

> **Still running an old version?** npx caches packages locally. If the update command behaves unexpectedly after a release, clear the cache:
> ```bash
> npx --yes clear-npx-cache
> npx --yes ai-heatmap@latest update
> ```

## Deployment

```bash
npm publish
```

### GitHub Pages

1. Enable GitHub Pages (Settings > Pages > Source: GitHub Actions)
2. Push `data.json` to `main` to trigger the first deploy
3. Manual deploy: Actions tab > "Deploy AI Heatmap" > "Run workflow"

### Vercel (SVG API)

```bash
npx --yes clear-npx-cache && npx --yes ai-heatmap@latest deploy
```

Or manually:

1. Import this repo on [vercel.com](https://vercel.com)
2. Deploy (zero config — `vercel.json` included)
3. Make public: Project Settings > Deployment Protection > Vercel Authentication > **OFF**
4. Use the deployed URL for dynamic SVG embeds

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=seunggabi/ai-heatmap&type=Date)](https://star-history.com/#seunggabi/ai-heatmap&Date)

## Sponsor

If this project helps you, consider supporting it:

[![GitHub Sponsors](https://img.shields.io/badge/Sponsor-❤️-ea4aaa?logo=github)](https://github.com/sponsors/seunggabi)

## License

MIT License - see [LICENSE](LICENSE) file for details

Copyright (c) 2026 seunggabi

## Author

**seunggabi**

- GitHub: [@seunggabi](https://github.com/seunggabi)
- Repository: [ai-heatmap](https://github.com/seunggabi/ai-heatmap)

---

Made with ❤️ using React, TypeScript, and Vite
