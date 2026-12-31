// @vitest-environment jsdom
// The page-start script asks for the feed files early; the data layer must use those answers
// instead of asking a second time, and pages without a feed must ask for nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { earlyFeedScript } from "@/lib/early-feed";
import { fetchFeed, resetStaticCache } from "@/lib/api";
import { MEDIA_BASE } from "@/lib/env";

const post = (i: number) => ({ id: `post-${i}`, kind: "short", title: `T${i}`, thumb: "t/a.webp" });
const FILES: Record<string, unknown> = {
  "feed/latest.json": { v: 7, updatedAt: "", archivePages: 0 },
  "feed/v7/hidden.json": { ids: [] },
  "feed/v7/new.json": [post(1)],
  "feed/v7/featured.json": [],
  "feed/v7/pool/s0.json": Array.from({ length: 100 }, (_, i) => post(i)),
  "feed/v7/pool/s1.json": [post(100), post(101)],
};

let asked: string[] = [];
function open(path: string) {
  window.history.replaceState(null, "", path);
  new Function(earlyFeedScript(MEDIA_BASE))();
}
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

beforeEach(() => {
  asked = [];
  resetStaticCache();
  localStorage.clear();
  delete (window as unknown as { __lgEarly?: unknown }).__lgEarly;
  vi.stubGlobal("fetch", (url: string) => {
    const path = url.replace(`${MEDIA_BASE}/`, "");
    asked.push(path);
    const data = FILES[path];
    return Promise.resolve(
      data === undefined
        ? { ok: false, status: 404, json: () => Promise.resolve(null) }
        : { ok: true, status: 200, json: () => Promise.resolve(data) },
    );
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("page-start feed requests", () => {
  it("Home: every file is asked for once, and the page uses those answers", async () => {
    open("/");
    await settle();
    const early = [...asked].sort();
    expect(early).toEqual(Object.keys(FILES).sort());
    const feed = await fetchFeed();
    expect(feed).toHaveLength(102);
    expect(asked).toHaveLength(early.length);
  });

  it("pages without a feed ask for nothing", async () => {
    for (const path of ["/about", "/privacy", "/search", "/studio", "/admin", "/login"]) {
      open(path);
      await settle();
    }
    expect(asked).toEqual([]);
  });

  it("a watch page asks for its own video straight away", async () => {
    open("/post/post-5");
    expect(asked).toEqual(["post/post-5.json", "feed/latest.json"]);
  });

  it("a failed early request falls back to a normal one", async () => {
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    open("/shorts");
    await settle();
    vi.stubGlobal("fetch", real);
    expect(await fetchFeed()).toHaveLength(102);
  });
});
