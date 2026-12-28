# Roadmap issue: real Android home widget

Labels: `roadmap`, `android`, `widget`, `enhancement`
Milestone: Mobile presence

## Problem
The web/PWA widget cannot be placed on the Android home screen. Users need total, last-session gain, today, top movers, market state and refresh time at a glance, without opening the app.

## Options
1. **TWA (Trusted Web Activity)** — wraps the PWA as an installable Android app; home-screen icon, but no true Glance widget. Lowest effort, reuses web code.
2. **Native Glance widget** — small Kotlin/Jetpack Glance module in this repo; reads the same `quotes.json`/`history.json` snapshots and a locally stored portfolio summary. True resizable home widget, periodic `WorkManager` refresh. More code, best result.
3. **Hybrid** — TWA shell + Glance widget module sharing data; widget tap opens the TWA.

Recommendation: option 3, phased: TWA first, then Glance.

## Acceptance
- [ ] Widget installable on Pixel-class Android, resizable, light/dark.
- [ ] Shows total, last-session gain (large, coloured), today, top mover, stale/closed state and last refresh time.
- [ ] Data from same-origin snapshots only; no account, no upload of portfolio.
- [ ] Refresh ≤ every 30 min via WorkManager; manual tap refresh; offline shows last snapshot with age.
- [ ] Tap opens app; long-press offers resize/remove per platform.
- [ ] Emulator + screenshot tests in CI before any APK delivery; signed install-over updates.
- [ ] Privacy: amounts hidden option (percentages only) for lock/home screen.

## Minimal implementation (local, unpublished)
`android/` Glance widget + TWA-style Custom Tab shell, WorkManager refresh
every 30 min from the same-origin `quotes.json` snapshot, cached summary in
local preferences, hide-amounts flag, tap opens the PWA. Web side:
`src/widget-summary.js` builds/redacts the summary the widget displays.
Pending: summary sync from web import, emulator screenshot CI, signed APK.
