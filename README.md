# Hushbound

A moonlit browser game about movement, timing, and stillness. Built with **Astro**, **Svelte 5**, TypeScript, Canvas, and the Web Audio API. Installable and playable offline after the first visit.

**Production URL:** [https://shubhamtatvamasi.com/hushbound/](https://shubhamtatvamasi.com/hushbound/)

## Play

Reach the moon gate before the timer expires.

| Signal | Action |
| --- | --- |
| **ROAM** | Hold the large control, **Space**, or **↑** to run. |
| **STEADY** | The watcher is turning. Release before its eyes open. |
| **STILL** | Stay released. Moving costs one spark and four metres. |

You begin with three sparks. A short, level-dependent grace period makes each gaze transition fair. Clear a path to unlock the next one. Scores reward distance, remaining time, preserved sparks, and path difficulty.

Clearing Fields also unlocks **Endless Night**: a 60-second score attack with no finish gate. Your speed rises every 40 metres, and its best score is saved separately.

Additional controls:

- **P** or **Escape** — pause/resume
- Sound and reduced-motion controls are available in the interface
- Switching tabs or losing window focus pauses an active run
- Progress and best scores are saved only in this browser's local storage

## Paths

1. **Whispering Fields** — 80 m, generous timing, an introduction to the rhythm
2. **Echoing Ruins** — 100 m, shorter warnings and less predictable openings
3. **The Moon Gate** — 120 m, the fastest crossing and smallest release window

**Endless Night** — 60 seconds, escalating speed every 40 m, and a separate best score

## Develop

Requires Node.js 22.12 or newer. Node 24 is recommended and used by deployment.

```sh
npm install
npm run dev
```

Astro serves the game at `http://localhost:4321/hushbound/` by default. If that port is occupied, Astro selects another and prints the URL.

### Verify

```sh
npm run check       # Astro, Svelte, and TypeScript diagnostics
npm run test        # Deterministic game-engine unit tests
npm run build       # Static production site in dist/
npm run ci          # All three checks used by GitHub Actions
```

### Browser tests

```sh
npx playwright install chromium webkit
npm run test:e2e
```

The Playwright suite builds and serves the production output, then checks mobile layouts and settings, keyboard and touch input, Endless Night, offline reload, pause behavior, landscape layouts, and a full winning run with saved progression. Chromium and WebKit projects cover browser-specific behavior; engine-specific duplicates are explicitly skipped.

## Project structure

```text
src/
  components/
    Game.svelte       # UI, input, lifecycle, accessibility, and game loop
    Icon.svelte       # Inline interface icons
  lib/
    game-engine.ts    # Authoritative fixed-step rules and scoring
    game-engine.test.ts
    scene.ts          # Original procedural Canvas artwork
    audio.ts          # Locally synthesized sound cues
    storage.ts        # Guarded local progress persistence
  pages/index.astro   # Metadata and hydrated Svelte island
  styles/global.css
public/
  favicon.svg
  manifest.webmanifest
  launcher and maskable icons
scripts/
  serve-dist.mjs    # Foreground production server used by browser tests
.github/workflows/deploy.yml
tests/e2e/game.spec.ts
```

The simulation uses small fixed steps so release windows do not change with display refresh rate. Canvas resolution is capped at 2× device pixel ratio for a sensible mobile GPU budget. There are no remote images, audio files, analytics, accounts, or backend calls. A build-time integration generates a versioned service worker that precaches the complete game for offline play.

See [docs/RESEARCH.md](docs/RESEARCH.md) for the design research and implementation rationale.

## Deploy to GitHub Pages

The workflow at `.github/workflows/deploy.yml` uses the official `withastro/action` and deploys on every push to `main`. It runs diagnostics, unit tests, the production build, and Chromium/WebKit browser tests before publishing.

1. Create or rename the GitHub repository to **`hushbound`**.
2. Push this project to its `main` branch.
3. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
4. Ensure `shubhamtatvamasi.com` is configured for your GitHub Pages account, normally on your main user/organization site.
5. Run the workflow if it does not start automatically. The deployed game will be available at `https://shubhamtatvamasi.com/hushbound/`.

Astro is configured with:

```js
site: 'https://shubhamtatvamasi.com'
base: '/hushbound'
```

There is deliberately **no `CNAME` file in this repository**. This game occupies a subpath and should not claim the root custom domain from the site that already manages it.

If you choose a different repository/path name, update `base` in `astro.config.mjs`, the canonical/OG URLs in `src/pages/index.astro`, and `start_url`/`scope`/icon paths in `public/manifest.webmanifest`.
