# bertucci

Donny Bertucci's personal site: one plain HTML page with no stylesheet.

- `index.html`: the whole site.
- `scripts/verify.mjs`: Playwright CLI for checking pages in Chromium. See `.agents/skills/browser-verification/SKILL.md`.

Hosted with GitHub Pages from the `main` branch root. `package.json` only holds dev tooling.

```bash
pnpm install && pnpm exec playwright install chromium
pnpm serve    # http://localhost:8000
pnpm verify
```
