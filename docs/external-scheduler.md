# External scheduler + live endpoint (free)

GitHub `schedule` is best-effort: runs are delayed under load and can be
dropped, which left `quotes.json` stale for hours. Browser CORS proxies
fail too. `cloudflare/worker.js` fixes both on the Workers free plan
(5 cron triggers/account, 100,000 requests/day, 50 subrequests/invocation;
verify current limits at developers.cloudflare.com/workers/platform/limits).

## What it does

1. **Scheduler** — cron `*/5 * * * 1-5` (UTC) checks the published
   snapshot age and, when it is ≥4 minutes old, dispatches `quotes.yml`
   via the GitHub API (`workflow_dispatch` is not schedule-dropped).
   Fresh snapshot ⇒ no dispatch; the workflow re-checks freshness itself,
   so overlap with the built-in GitHub cron is harmless. A failed dispatch
   fails the cron run visibly instead of going stale silently.
2. **Live endpoint** — `GET /quotes?symbols=SPY,EURUSD=X` fetches Yahoo
   server-side (no CORS) and returns the snapshot JSON shape with CORS
   headers, max 30 symbols, partial failures listed. Paste the Worker URL
   into Settings → live-quote endpoint; it is stored only in your browser
   and the app then makes one batch request instead of racing proxies.
   Without it, everything keeps working as before (snapshot + proxies).

At 5-minute cadence on weekdays the scheduler uses ~1,440 invocations/week
plus your own `/quotes` calls — far inside the free quota. Note the free
plan's 10 ms CPU/invocation: keep symbol lists ≤30 (enforced).

## Deploy (one time, ~5 minutes) — no PAT needed

```bash
cd cloudflare
npx wrangler login
npx wrangler deploy
# paste the printed https://portfolio-tracker-quotes.<account>.workers.dev
# into the app: Settings -> live-quote endpoint. Done.
```

That is the recommended free route: the live endpoint needs **no GitHub
token at all** — the app fetches fresh prices through the Worker on every
refresh (15s default), so snapshot freshness no longer decides what you
see; `quotes.json` is only the offline/fallback paint. The cron trigger
no-ops until a token exists.

Optional, only if you also want the snapshot itself refreshed every
5 minutes: `npx wrangler secret put GITHUB_TOKEN` with a fine-grained
personal access token scoped to **only this repository** with
**Actions: Read and write**. It lives in Cloudflare secrets, never in git. Adjust `GITHUB_REPO`/`SNAPSHOT_URL` in
`wrangler.toml` for a fork; optionally set `ALLOWED_ORIGIN` to your Pages
origin to restrict CORS.

Verify: `curl https://<worker>/health`, then
`curl "https://<worker>/quotes?symbols=SPY"`, and watch the snapshot
`generatedAt` advance every ~5 minutes on a weekday. Rollback: delete the
Worker (or its cron trigger); GitHub cron remains as fallback.

## Alternatives considered

cron-job.org and similar free pingers can call the same dispatch API, but
the GitHub token then lives in a third-party dashboard and there is no
live-quote endpoint or freshness pre-check. A paid scheduler adds nothing
here. Yahoo's unofficial endpoint can change without notice — the snapshot,
Stooq and cost-basis fallbacks remain, and stale data is always labelled.
