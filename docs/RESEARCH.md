# Hushbound — research and design notes

## Product direction

The brief called for an original, mobile-friendly stop-and-go game using Astro and Svelte, with static GitHub Pages deployment beneath a personal domain.

**Chosen name:** Hushbound
**Chosen repository/path:** `hushbound`
**Tagline:** “Run with the whisper. Freeze beneath the gaze.”

The name is short enough for a mobile header, works as a URL, and supports an original world rather than referencing an existing franchise. A preliminary name search rejected alternatives that already referred to other games or apps. This is a naming check, not a legal trademark clearance.

## Experience research

The central design risk of a one-button reaction game is unfairness. A signal that changes instantly with no forgiveness makes touch input feel arbitrary, while a perfectly predictable rhythm removes tension. Hushbound addresses that with:

- A three-state system: **ROAM**, **STEADY**, and **STILL**.
- A visible amber turning phase before every gaze.
- An additional release grace period of 220 ms on path one, 160 ms on path two, and 120 ms on path three.
- One penalty at most per gaze phase, preventing a single late release from draining every spark.
- Three sparks and a four-metre setback, so an early mistake teaches rather than immediately ends a run.
- Short 48–54 second timers and compact distances for replayable sessions.
- Unlockable paths, per-path best scores, and completion bonuses for retention without accounts or a service.
- A 60-second Endless Night score attack, unlocked after the first clear. Speed rises every 40 metres, providing a replayable mode without changing the core controls.

The signals use words, symbols, posture, and sound in addition to color. The main action remains in a fixed thumb-friendly location rather than asking players to tap a moving target.

## Mobile input research

MDN's Pointer Events guidance recommends pointer capture when a press must continue to be tracked outside the original element. Hushbound calls `setPointerCapture()` on press and handles `pointerup`, `pointercancel`, and lost capture. This avoids the common mobile bug where sliding a finger off a button leaves the game running.

The control also uses `touch-action: none`, prevents the context menu, supports keyboard equivalents, releases on blur, and pauses when the page becomes hidden. Layouts use dynamic viewport units, safe-area padding, portrait and landscape breakpoints, and no hover-only interactions.

The primary control is much larger than WCAG 2.2's 24 × 24 CSS-pixel Level AA minimum. Header controls are at least 42–44 CSS pixels, exceeding the 44 × 44 enhanced target in the standard layout.

## Motion and audio research

Operating-system reduced-motion preferences are respected automatically. The in-game setting also removes camera shake and ambient drift while preserving essential gameplay feedback. CSS transitions are reduced by the system media query as well.

Audio is supplementary and starts only after user interaction. MDN's Web Audio guidance recommends creating or resuming `AudioContext` inside a user gesture to comply with browser autoplay policies. Hushbound synthesizes short cues locally, provides a persistent mute control, and never depends on sound alone.

## Architecture research

Astro's official Svelte integration hydrates the Svelte 5 game island. Astro supplies the static metadata and shell; Svelte owns interaction and rendering. This gives a static deployment with no server runtime.

The timing rules are independent of the DOM in `src/lib/game-engine.ts`. The animation loop passes real visible-frame elapsed time into a fixed-step simulation, so high-refresh and low-refresh devices receive the same movement and penalty rules. Exceptionally long frames pause rather than silently slowing the clock. Canvas art is procedural and capped at 2× DPR. Latin-only local fonts avoid third-party requests and unused subsets. Storage and audio calls fail safely when unavailable.

## Deployment research

Astro's GitHub Pages guide recommends `withastro/action`. The workflow uses that action with Node 24, runs checks before building, and publishes through `actions/deploy-pages`.

The requested URL is a **subpath of an existing custom domain**, not a custom domain owned by this project. Therefore:

- `site` is `https://shubhamtatvamasi.com`.
- `base` is `/hushbound` so generated asset URLs work beneath the subpath.
- No project-level `CNAME` is included, avoiding a conflict with the site that manages the root domain.
- GitHub Pages **Source** must be **GitHub Actions**.

## Sources

- [Astro — Svelte integration](https://docs.astro.build/en/guides/integrations-guide/svelte/)
- [Astro — Deploy to GitHub Pages](https://docs.astro.build/en/guides/deploy/github/)
- [MDN — Pointer Events and pointer capture](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events#capturing_the_pointer)
- [MDN — Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)
- [MDN — `prefers-reduced-motion`](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- [W3C — WCAG 2.2 Target Size (Minimum), 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum)
- [W3C — WCAG 2.2 Target Size (Enhanced), 2.5.5](https://www.w3.org/TR/WCAG22/#target-size-enhanced)
- [MDN — Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)

## Verification

- Astro/Svelte/TypeScript diagnostics: zero errors and warnings
- Unit tests: 19 passing engine, audio, and storage tests
- Browser tests: 27 passing Playwright scenarios across Chromium and WebKit, with 3 engine-specific duplicates intentionally skipped
- Offline test: production reload and game start succeed with the network disabled
- Production static build: successful; 284 KB across 16 files at time of verification
- Production Lighthouse: 100 accessibility, 100 best practices, 100 SEO, with no reported failures
- Manual Chromium checks: menu, instructions, and live gameplay without console errors
