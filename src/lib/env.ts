// Public browser settings only (VITE_ values are shipped to every visitor; never put a secret here).
const raw = (import.meta.env["VITE_MEDIA_BASE"] as string | undefined)?.trim();

/** Where the published feed files and media live (static files behind the CDN). */
export const MEDIA_BASE = (raw || "https://media.loopgramchannel.com").replace(/\/+$/, "");

/** Where the browser reads the feed files. The media bucket only answers pages on the live site,
 *  so while developing the dev server passes these reads on (devMedia in src/server.ts).
 *  Built sites and tests always read the media address directly. */
export const FEED_BASE =
  import.meta.env.DEV && import.meta.env.MODE !== "test" && typeof window !== "undefined"
    ? "/__media"
    : MEDIA_BASE;

/** The same address as fixed text for the page-start script (early-feed.ts): identical on the
 *  server and in the browser, so the prebuilt page and the running page agree. */
export const PAGE_FEED_BASE =
  import.meta.env.DEV && import.meta.env.MODE !== "test" ? "/__media" : MEDIA_BASE;

/** True only in the plain-file build for Cloudflare Pages, which has no server: owner pages
 *  (Studio, sign-in, settings) are switched off there and show "Page not found". */
export const STATIC_SITE = import.meta.env["VITE_STATIC_SITE"] === "1";

/** Mock mode: the data layer serves 60 made-up posts and requests nothing (for building pages offline). */
export const USE_MOCK = import.meta.env["VITE_USE_MOCK"] === "true";

/** Owner server address. Used only by the /admin page; visitor pages never request it. */
export const ADMIN_API_BASE = (
  (import.meta.env["VITE_ADMIN_API_BASE"] as string | undefined)?.trim() ||
  "https://admin-api.loopgramchannel.com"
).replace(/\/+$/, "");
