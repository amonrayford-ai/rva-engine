# RVA Events — free live ingestion

The app is static on GitHub Pages, so "live" works like this:

1. A **GitHub Action** runs daily at **09:15 UTC** (4:15 AM EST / 5:15 AM EDT) and on manual dispatch.
2. `ingest/build-events.mjs` pulls public Richmond sources, normalizes them into the app's event shape, merges the curated baseline, deduplicates, and writes:
   - `events.json` — the feed (for checks/inspection)
   - `events.js` — `window.RVA_LIVE_DATA = { ... }`, loaded synchronously by `app.html`
   - `ingest/last-run.json` — per-source health report
3. The Action commits changed files to `main`; GitHub Pages redeploys. The app loads `events.js` at open and uses the embedded curated snapshot as an offline fallback.
4. While a tab is open, `events-live.js` checks `events.json` every 15 minutes and offers a **Refresh** chip when a newer feed exists.

## Current sources (free / keyless)

| Source | Method | Notes |
|---|---|---|
| Eventbrite Richmond | JSON-LD on public listing page | ~57 events; date-only listings show "Time TBA" rather than an invented time |
| Eventbrite on GitHub Actions | Firecrawl raw-HTML fallback | Eventbrite returns HTTP 405 to GitHub runner IPs; the same public JSON-LD is parsed from Firecrawl raw HTML |
| Eventbrite Henrico / Chesterfield | JSON-LD on metro listing pages | Metro coverage; duplicates merge with Richmond listings |
| RICtoday (6AM City) | JSON-LD embedded in React flight payload | ~30 Richmond events; parser handles the escaped payload |
| Visit Richmond | JSON-LD | Currently exposes 3 featured events on the listing page |
| VCU Events Calendar | Localist API (`/api/2/events`) | University events/lectures/athletics; 60-day window |
| Henrico County Events | JSON-LD | County calendar, including Henrico/Chesterfield-area events |
| The Valentine | WordPress JSON-LD | History museum events |
| Lewis Ginter Botanical Garden | WordPress The Events Calendar API | 24 events kept this run |
| American Civil War Museum | WordPress The Events Calendar API | 7 events kept this run |
| Maymont | WordPress The Events Calendar API | 13 events kept this run |
| Richmond Symphony | WordPress The Events Calendar API | 9 events kept this run |
| The Camel | Custom Webflow event adapter + show-detail times | 30 music/comedy/open-mic events |
| Virginia Museum of Fine Arts | Custom calendar + event-detail parser (Days/Times) | 11 events kept; multi-date events expanded into individual occurrences |
| Science Museum of Virginia | Custom event-card parser (dates/times) | 7 events kept |
| Virginia Rep | Custom performance-calendar parser | 39 performances across November Theatre, Hanover Tavern, etc. |
| Richmond Kickers | Google Calendar ICS | Offseason currently; source remains wired |
| Richmond Public Library | LibCal ICS for 9 branches | ~3,250 raw occurrences over 60 days; recurring events are individual ICS entries |
| Style Weekly | Firecrawl fallback | Enabled via GitHub secret `FIRECRAWL_API_KEY`; 1 event kept |
| The Broadberry / Richmond Music Hall | Firecrawl fallback | Enabled via GitHub secret `FIRECRAWL_API_KEY`; 12 events kept |
| Ticketmaster Discovery API | API | Enabled when `TICKETMASTER_API_KEY` is set; covers major ticketed venues in a 40-mile radius |
| SeatGeek API | API | Enabled when `SEATGEEK_CLIENT_ID` is set |
| RVA Engine baseline | `ingest/baseline-events.json` | The 165-event curated snapshot extracted from the previous app build; filtered to the 60-day window |

The latest GitHub Actions run with the Firecrawl secret produced **1017 events** from **20 live sources** (counts vary slightly run-to-run because these are live feeds). The breakdown is roughly: RPL ~677, baseline ~78, Eventbrite Richmond ~53, VaRep ~39, The Camel ~30, Lewis Ginter ~24, RICtoday ~16–23, The Broadberry ~14, Maymont ~13, VMFA ~11, Richmond Symphony ~9, VCU ~9, Valentine ~8, Science Museum ~7, ACWM ~7, plus metro/other sources. Metro localities are labeled `Henrico`/`Chesterfield`/`Hanover`; `area` falls back to that locality. RPL and baseline still dominate because library branches publish many daily programs and the baseline contains curated December events. Additional coverage unlocks when `TICKETMASTER_API_KEY` and `SEATGEEK_CLIENT_ID` are added.

## Run locally

```bash
node ingest/build-events.mjs
node --test ingest/test/events.test.mjs
```

No npm dependencies are required; Node 20+ (the Action uses Node 22) is sufficient.

Useful flags:

```bash
node ingest/build-events.mjs --now=2026-12-15T05:00:00Z   # deterministic run
node ingest/build-events.mjs --no-write                    # dry run, prints counts only
```

The Firecrawl adapter only runs when `FIRECRAWL_API_KEY` is set. Do not put keys in `app.html`, Git, screenshots or chat; add the key as a GitHub repository secret. With no secret, Style Weekly is reported as `skipped` and the run still succeeds.

## App integration

`tools/integrate-live-events.mjs` patched the built `app.html` once (and is kept for reproducibility):

- Replaced the inline `const RVA_LIVE_DATA` with `const RVA_LIVE_DATA_FALLBACK`.
- `LIVE_EVENTS` now prefers `window.RVA_LIVE_DATA` (from `events.js`) and falls back to the embedded snapshot.
- Added `<script src="events.js"></script>` and `<script src="events-live.js" defer></script>` before the boot loader.
- Recomputed the CSP `script-src` hashes for every inline script.
- Refreshed `sw.js` asset hashes and bumped the cache version (`2.1.2-live-<app-hash>`).

`events.js`, `events.json` and `events-live.js` are **not** precached by the service worker, so they are fetched fresh on each open; the page itself is network-first in the existing service worker.

### Static fallback

The inline 165-event snapshot is still in `app.html` and remains the offline/fallback source. If `events.js` is blocked or missing, the app boots with the fallback; this was verified in a browser with `events.js` aborted. A separate baseline copy lives in `ingest/baseline-events.json` for the pipeline. Future cleanup should replace the inline fallback with the last generated snapshot when regenerating `app.html`.

## Test coverage

`node --test ingest/test/events.test.mjs` covers:

- America/New_York date parsing (including date-only events)
- regular JSON-LD and escaped React-flight JSON-LD
- LibCal ICS parsing
- normalization into RVA's event contract
- dedupe/merge priority
- output contract (unique IDs, allowed categories, valid times, tags)
- app integration markers, CSP hash consistency, service-worker version, and `events.js`/`events-live.js`

Browser verification was done with Playwright against the local static site:
- live feed loaded **1017 events**, version `2.1.2-live`, no page/console errors;
- with `events.js` blocked, the app still booted from the embedded fallback with no errors.

## Known limits / next adapters

- This is Phase 1: the app reads a **daily** static snapshot. For hourly live updates, move the same builders to a Cloudflare Worker with a KV/`/events` endpoint; the data contract is already defined.
- "Every social post" is not guaranteed. Direct X scraping was blocked in earlier work, and Instagram/Facebook/TikTok have login/API constraints. Add approved APIs or licensed sources before promising social completeness.
- Venue calendars (Altria, Dominion Energy Center, The Broadberry, The Camel, The National, VMFA, Science Museum, Maymont, Lewis Ginter, etc.) and Style Weekly/RVA Hub/CultureWorks need additional adapters or Firecrawl keys.
- Root/admin review for unverified social or image-only events is not in Phase 1; those should not be auto-published.
- `events.js` and `events.json` grow with coverage (currently ~850 events, ~1 MB combined); watch page weight and consider splitting later.
