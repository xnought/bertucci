---
name: browser-verification
description: >-
  Open the bertucci site in real Chromium via Playwright from the CLI: serve it locally, capture
  console logs, page errors, failed requests, broken links, horizontal overflow, full-page
  screenshots, and frame-by-frame screenshots of animations. Use whenever changing index.html,
  and look at the screenshots before calling it done.
---

# Browser verification CLI (`scripts/verify.mjs`)

The site is plain HTML with no build step. `scripts/verify.mjs` serves the repo root on a random
port, opens each page in headless Chromium, prints the browser console, and exits 1 on any
problem.

## Setup

```bash
pnpm install
pnpm exec playwright install chromium
```

## Quick start

```bash
# Check the home page at desktop and phone widths, save screenshots, check every external link
pnpm verify --viewport 1200x900 --viewport 390x844 --screenshot screenshots/home.png --check-links

# Serve the site for a person to look at (port 8000)
pnpm serve
```

Screenshots go under `screenshots/` (gitignored). Read the PNGs to judge the result.

## Options

| Flag | Default | Description |
|---|---|---|
| `--page <path>` | `""` (the root or `--url`) | Page or query to open, relative to the base. Repeatable. |
| `--url <url>` | local server | Test an already-running or deployed site instead of the local server. |
| `--viewport <WxH>` | `1200x900` | Viewport size. Repeatable; each page runs at each size. |
| `--dark` | off | Emulate `prefers-color-scheme: dark`. |
| `--reduced-motion` | off | Emulate `prefers-reduced-motion: reduce`. |
| `--screenshot <path>` | none | Full-page PNG. With several pages/viewports, a suffix is added per run. |
| `--click <selector>` | none | Click after load. Repeatable. |
| `--press <key>` | none | Press a key after load. Repeatable. |
| `--settle-ms <ms>` | `0` | Wait after load, before clicks and presses (for example, until an animation finishes). |
| `--wait-ms <ms>` | `0` | Wait after clicks/presses before checks and screenshots. |
| `--frames <n>` / `--every <ms>` | `0` / `80` | Save `n` viewport screenshots `ms` apart as `<screenshot>-fNN.png`, plus a labeled contact sheet `<screenshot>-sheet.png`. Use for motion. |
| `--clock` | off | Drive time with a paused fake clock so frames land exactly `--every` ms apart. Without it, each screenshot takes real time and motion looks compressed. CSS and Web Animations still run on real time. |
| `--check-links` | off | Fetch every external link on the page and fail on 4xx/5xx or network errors. |
| `--timeout <ms>` | `15000` | Navigation and click timeout. |
| `--headed` | off | Show the browser window. |
| `--serve` / `--port <n>` | off / random | Only serve the site, no checks. |

The run fails on `console.error`, uncaught page errors, failed requests, HTTP status >= 400, a page
wider than the viewport, and broken links when `--check-links` is set.

## Extending

If you need more observability (new interactions, timing assertions, DOM dumps), add it to
`scripts/verify.mjs` and update this file.
