// Keeps an open page current: asks the media address whether a newer feed was published, and
// when one was, reloads every list on screen. Static files only: no server, no database.
import type { QueryClient } from "@tanstack/react-query";
import { checkForUpdate } from "./api";
import { USE_MOCK } from "./env";
import { resetFeedOrder } from "./posts-query";

export const SYNC_EVERY_MS = 60_000;
export const SYNC_GAP_MS = 15_000;
/** Query names that show published content (owner screens keep their own rules). */
export const SYNCED = ["posts", "featured", "post", "related-older", "tag", "tags", "feed", "search"];

/** One check. True when a newer feed was found and the lists were reloaded. */
export async function syncOnce(qc: QueryClient): Promise<boolean> {
  if (!(await checkForUpdate())) return false;
  resetFeedOrder();
  await qc.invalidateQueries({ predicate: (q) => SYNCED.includes(String(q.queryKey[0])) });
  return true;
}

/** Checks every minute while the page is visible, and when the visitor returns or reconnects. */
export function startFeedSync(qc: QueryClient): () => void {
  if (typeof window === "undefined" || USE_MOCK) return () => {};
  let last = Date.now();
  let busy = false;
  const check = () => {
    if (busy || document.visibilityState === "hidden" || navigator.onLine === false) return;
    if (Date.now() - last < SYNC_GAP_MS) return;
    busy = true;
    last = Date.now();
    void syncOnce(qc)
      .catch(() => false)
      .then(() => {
        busy = false;
      });
  };
  const timer = setInterval(check, SYNC_EVERY_MS);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  window.addEventListener("online", check);
  window.addEventListener("pageshow", check);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("focus", check);
    window.removeEventListener("online", check);
    window.removeEventListener("pageshow", check);
  };
}
