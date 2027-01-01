// Small safeguards for older browsers. Nothing here changes how a page looks.

/** A signal that gives up after `ms`. Older browsers have no AbortSignal.timeout. */
export function timeoutSignal(ms: number): AbortSignal | null {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function")
    return AbortSignal.timeout(ms);
  if (typeof AbortController === "undefined") return null;
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms);
  return stop.signal;
}

/** True when the browser can tell when something scrolls into view. */
export const canWatchScroll = (): boolean =>
  typeof window !== "undefined" && typeof window.IntersectionObserver === "function";

function legacyCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** Copies text: the modern clipboard first, the older way when it is missing or blocked. */
export async function copyPlain(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return legacyCopy(text);
  }
}
