# src/lib

- `/admin` changes posts only through `admin-api.ts`, which picks once per visit: the owner Worker (`/admin/*`, or `/api/admin/*` when a not-yet-redeployed copy answers 404), or this app's owner functions when the Worker is unreachable; a change is never rerouted midway. Why: no double saves, and Admin works before a Worker redeploy.
- In development only, the browser reads feed JSON through `/__media/` (`FEED_BASE` in env.ts, `devMedia` in server.ts); builds and tests read the media address directly. Why: the bucket's CORS answers only the live site.
- Owner Worker publishes in steps: `publishSnapshot({limit: PUBLISH_STEP})` answers `more`; `admin-api.ts` repeats "publish" (never `full`); only the last call writes `feed/latest.json`. Why: each request stays small at any library size.
- Feed pages start their feed files from the page-start script (`early-feed.ts`, first in `<head>`); `api.ts` `getJson` uses each answer once via `takeEarly`. Why: the first pictures must not wait for the page code.
