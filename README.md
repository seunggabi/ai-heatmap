# AI Heatmap

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![GitHub Stars](https://img.shields.io/github/stars/seunggabi/ai-heatmap?style=social)](https://github.com/seunggabi/ai-heatmap/stargazers)

See how much you use Claude Code and Codex, one square per day, like the GitHub contribution graph.

![AI Heatmap with statistics](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/full.svg)

[Live example](https://heatmap.seunggabi.com/)

## Install

You need [Node.js](https://nodejs.org) 20 or later, [Git](https://git-scm.com) and the [GitHub CLI](https://cli.github.com). Then run one line, on macOS, Windows or Linux:

```bash
npx --yes --allow-git=root github:seunggabi/ai-heatmap hook install
```

It does the rest for you:

1. Logs you in to GitHub, if you are not
2. Creates the public repo `{user}-ai-heatmap`
3. Turns on your page, `https://{user}.github.io/{user}-ai-heatmap/`
4. Uploads your usage, now and after every session
5. On your first computer, asks whether to show the heatmap on your GitHub profile

**Using Codex?** Open it once, type `/hooks` and trust the new hook. If you install Codex later, run the line above again.

**More than one computer?** Run the same line on each. They add up in one heatmap.

**Updating?** Run the same line again on each computer. This updates the uploader, not the page in your heatmap repo. To update how the page is deployed, replace `.github/workflows/deploy.yml` there with [the current one](.github/workflows/deploy.yml).

> **What is public:** your daily cost, in total and per model, token counts and model names, in one file per computer. The file is named after an anonymous id, or after your `--name`. Versions up to 1.17 used the [serial number or name of the computer](#questions), and that file keeps its name. Your prompts and code are never uploaded.

## GitHub profile

Answered no during the install, or installed before this existed? Add it any time:

```bash
npx --yes --allow-git=root github:seunggabi/ai-heatmap profile
```

The last year of your heatmap, with its total cost, appears at the end of your profile README. It follows the light or dark mode of the visitor. If you have no profile README, one is created.

You can move the block between the two `ai-heatmap` comments anywhere in the README. To remove the heatmap, delete that block.

## Examples

| Options | Result |
|---|---|
| `colorScheme=light` | ![Light](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/light.svg) |
| `colorScheme=dark` | ![Dark](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/dark.svg) |
| `theme=blue` | ![Blue](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/blue.svg) |
| `theme=orange` | ![Orange](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/orange.svg) |
| `theme=pink` | ![Pink](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/pink.svg) |
| `theme=blue` `blockRadius=8` | ![Round](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/round.svg) |
| `days=90` | ![Last 90 days](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/90-days.svg) |

These use `stats=false` and `weekday=false`. With `stats` on, the averages appear below, here in dark:

![With statistics](https://raw.githubusercontent.com/seunggabi/ai-heatmap/main/docs/examples/stats.svg)

With `weekday` on as well, you get the image at the top of this page.

## Options

Set them in `public/heatmap.config.json` of your heatmap repo. They apply to your page and to `heatmap.svg` from the next upload on. The image on your GitHub profile only follows `theme`.

| Option | Default | Description |
|---|---|---|
| `colorScheme` | `light`, `dark` in a new repo | `light` or `dark` |
| `theme` | same as `colorScheme` | `light`, `dark`, `blue`, `orange`, `pink` |
| `days` | image: all, page: `364` | Only the last N days. On the page the default applies only when `start`, `end` and `days` are all unset; `0` shows everything |
| `start`, `end` | all | Only these dates, as `YYYY-MM-DD` |
| `stats` | `true` | Averages, peak and active days |
| `weekday` | `true` | Average per weekday |
| `blockSize`, `blockMargin`, `blockRadius` | `16`, `4`, `3` | Size, gap and roundness of the squares |
| `bg`, `textColor` | automatic | Any CSS color |

To try them out, add them to the address of your page: `?theme=blue&days=90`. With any option in the address, the bottom of the page lists a few more.

To show the image somewhere else:

```markdown
![AI Heatmap](https://{user}.github.io/{user}-ai-heatmap/heatmap.svg)
```

<details>
<summary><b>Different images from one address (Vercel, optional)</b></summary>

GitHub Pages serves one fixed image. With a free [Vercel](https://vercel.com) account, you can put the options in the image address instead:

```markdown
![AI Heatmap](https://{user}-ai-heatmap.vercel.app/api/heatmap?theme=blue&days=365)
```

1. Import your heatmap repo on Vercel and deploy it
2. Turn off **Project Settings > Deployment Protection > Vercel Authentication**

These images ignore `heatmap.config.json`, so put every option in the address.

</details>

## Commands

Put these after `npx --yes --allow-git=root github:seunggabi/ai-heatmap`:

| Command | What it does |
|---|---|
| `hook install` | Set up or update this computer |
| `hook status` | Show the last upload and the last error |
| `hook uninstall` | Stop uploading from this computer |
| `profile` | Show the heatmap on your GitHub profile |
| `update` | Upload once, now |
| `delete` | Delete your heatmap repo, without asking again. Run `hook uninstall` on each computer and `gh auth refresh -s delete_repo` first |

## Questions

<details>
<summary><b>The heatmap does not update</b></summary>

Run `hook status` to see the last error. Uploads happen when a session ends, at most once every 10 minutes. A failed one is tried again after the next session.

With several GitHub accounts, the active one is used. Change it with `gh auth switch`.

</details>

<details>
<summary><b>Which usage is counted?</b></summary>

What Claude Code, Codex and [other coding agents](https://ccusage.com) log on your computer. Claude on the web and in the chat apps leaves no logs, so it is not counted.

The first upload can only include the logs that are still on your computer.

</details>

<details>
<summary><b>PowerShell says that running scripts is disabled</b></summary>

Type `npx.cmd` instead of `npx`.

</details>

<details>
<summary><b>What does <code>--allow-git=root</code> do?</b></summary>

npm 12 blocks packages from GitHub and stops with the error `EALLOWGIT`. This allows only the one named in the command.

</details>

<details>
<summary><b>Can I use another repo name?</b></summary>

Yes, add `--repo my-heatmap` to `hook install` on every computer, and to `update` and `delete`.

</details>

<details>
<summary><b>My data file has the serial number of my computer in its name</b></summary>

Versions up to 1.17 did that. In your heatmap repo, rename the file to `data-{new name}.json`, then run `hook install --name {new name}`.

</details>

## Thanks

Built on [ccusage](https://github.com/ryoppippi/ccusage) and [react-activity-calendar](https://github.com/grubersjoe/react-activity-calendar). If it helps you, you can [sponsor it](https://github.com/sponsors/seunggabi).

[MIT License](LICENSE) © 2026 [seunggabi](https://github.com/seunggabi)
