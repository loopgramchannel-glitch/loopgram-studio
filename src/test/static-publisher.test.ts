// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Post, type PostT } from "../lib/posts";
import { publishSnapshot, sqlMetaStore, type FeedStore, type MetaStore } from "../lib/publish-core";
import { requestPagesRebuild, resetRebuildGap } from "../lib/static-publisher.server";

function memoryStore() {
  const files = new Map<string, string>();
  const caches = new Map<string, string>();
  const puts: string[] = [];
  const store: FeedStore = {
    get: async (key) => files.get(key) ?? null,
    put: async (key, body, cache) => {
      files.set(key, body);
      caches.set(key, cache);
      puts.push(key);
    },
    del: async (key) => {
      files.delete(key);
    },
    list: async (prefix) => [...files.keys()].filter((k) => k.startsWith(prefix)),
  };
  return { files, caches, puts, store };
}

function memoryMeta() {
  const values = new Map<string, string>();
  let versions: { v: number; at: number }[] = [];
  const meta: MetaStore = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    addVersion: async (v, at) => {
      if (!versions.some((x) => x.v === v)) versions.push({ v, at });
    },
    versions: async () => versions,
    dropVersions: async (vs) => {
      versions = versions.filter((x) => !vs.includes(x.v));
    },
  };
  return { meta, values, versions: () => versions };
}

const post = (id: string, createdAt: number): PostT =>
  Post.parse({ id, title: `Video ${id}`, videoUrl: `https://example.com/${id}.mp4`, createdAt });
const HOUR = 3_600_000;

describe("publishing in steps of 20 files", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => post(`clip${String(i).padStart(3, "0")}`, i + 1));
  const run = async (
    store: FeedStore,
    meta: MetaStore,
    posts: PostT[],
    puts: string[],
    start: number,
    full = false,
  ) => {
    let steps = 0;
    let most = 0;
    let result = await publishSnapshot(store, meta, posts, new Date(start), { limit: 20, full });
    for (;;) {
      steps++;
      const files = puts.splice(0).filter((k) => k.startsWith("post/") || k.startsWith("search/"));
      most = Math.max(most, files.length);
      if (!result.more) break;
      if (steps > 50) throw new Error("never finished");
      result = await publishSnapshot(store, meta, posts, new Date(start + steps), { limit: 20 });
    }
    return { steps, most, result };
  };

  it("writes at most 20 post and search files per call and goes live only on the last one", async () => {
    const { files, puts, store } = memoryStore();
    const { meta } = memoryMeta();
    const first = await publishSnapshot(store, meta, many(1), new Date(1000));
    puts.splice(0);
    const posts = many(65);
    const step = await publishSnapshot(store, meta, posts, new Date(2000), { limit: 20 });
    expect(step.more).toBe(true);
    expect(step.left).toBeGreaterThan(0);
    expect(puts.length).toBe(20);
    expect(puts).not.toContain("feed/latest.json");
    expect(JSON.parse(files.get("feed/latest.json") ?? "{}").v).toBe(first.v);
    puts.splice(0);

    const { steps, most, result } = await run(store, meta, posts, puts, 3000);
    expect(steps).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(20);
    expect(result).toMatchObject({ more: false, left: 0, posts: 65 });
    expect(JSON.parse(files.get("feed/latest.json") ?? "{}").v).toBe(result.v);
    for (const p of posts) expect(files.has(`post/${p.id}.json`), p.id).toBe(true);
  });

  it("leaves published videos alone on the next publish", async () => {
    const { puts, store } = memoryStore();
    const { meta } = memoryMeta();
    const posts = many(65);
    await publishSnapshot(store, meta, posts, new Date(1000));
    puts.splice(0);
    const again = await publishSnapshot(store, meta, posts, new Date(2000), { limit: 20 });
    expect(again).toMatchObject({ more: false, written: 0 });
    expect(puts.filter((k) => k.startsWith("post/") || k.startsWith("search/"))).toEqual([]);
  });

  it("rebuilds everything in steps of 20, and a hidden video stays hidden", async () => {
    const { files, puts, store } = memoryStore();
    const { meta } = memoryMeta();
    await publishSnapshot(store, meta, many(65), new Date(1000));
    const kept = many(65).slice(1);
    await publishSnapshot(store, meta, kept, new Date(2000));
    for (const key of [...files.keys()]) if (key.startsWith("post/")) files.delete(key);
    puts.splice(0);
    const { steps, most, result } = await run(store, meta, kept, puts, 3000, true);
    expect(steps).toBeGreaterThanOrEqual(4);
    expect(most).toBeLessThanOrEqual(20);
    for (const p of kept) expect(files.has(`post/${p.id}.json`), p.id).toBe(true);
    expect(files.has("post/clip000.json")).toBe(false);
    expect(JSON.parse(files.get(`feed/v${result.v}/hidden.json`) ?? "{}").ids).toContain("clip000");
  });

  it("stops instead of looping when nothing can be stored", async () => {
    const { store } = memoryStore();
    const { meta } = memoryMeta();
    await publishSnapshot(store, meta, many(1), new Date(1000));
    const broken: FeedStore = { ...store, put: async () => Promise.reject(new Error("down")) };
    await expect(publishSnapshot(broken, meta, many(65), new Date(2000), { limit: 20 })).rejects.toThrow();
  });
});

describe("publishing the visitor files after a Studio change", () => {
  it("writes versioned files first, search files next and the manifest last", async () => {
    const { files, caches, puts, store } = memoryStore();
    const { meta } = memoryMeta();
    const result = await publishSnapshot(store, meta, [post("aaa", 1), post("bbb", 2)], new Date(1000));
    expect(files.has("post/aaa.json")).toBe(true);
    expect(files.has("post/bbb.json")).toBe(true);
    expect(puts.at(-1)).toBe("feed/latest.json");
    const at = (key: string) => puts.indexOf(key);
    for (const key of ["post/aaa.json", `feed/v${result.v}/new.json`, `feed/v${result.v}/hidden.json`]) {
      expect(at(key), key).toBeGreaterThanOrEqual(0);
      expect(at(key), key).toBeLessThan(at("search/idx/vid.json"));
    }
    expect(at("search/idx/vid.json")).toBeLessThan(at("feed/latest.json"));
    expect(result.posts).toBe(2);
    expect(JSON.parse(files.get("feed/latest.json") ?? "{}").v).toBe(result.v);
    expect(caches.get("feed/latest.json")).toBe("public, s-maxage=30, max-age=30, stale-while-revalidate=300");
    expect(caches.get("post/aaa.json")).toBe("public, s-maxage=300, max-age=300");
    expect(caches.get(`feed/v${result.v}/new.json`)).toBe("public, max-age=31536000, immutable");
  });

  it("removes a deleted post everywhere and reports its files for the CDN purge", async () => {
    const { files, store } = memoryStore();
    const { meta } = memoryMeta();
    const first = await publishSnapshot(store, meta, [post("aaa", 1), post("bbb", 2)], new Date(1000));
    const second = await publishSnapshot(store, meta, [post("bbb", 2)], new Date(2000));
    expect(files.has("post/aaa.json")).toBe(false);
    expect(files.has("post/bbb.json")).toBe(true);
    expect(second.gone).toEqual(["aaa"]);
    expect(second.deleted).toContain("post/aaa.json");
    expect(second.v).toBeGreaterThan(first.v);
    expect(files.get(`feed/v${second.v}/new.json`)).not.toContain('"aaa"');
    expect(JSON.parse(files.get(`feed/v${second.v}/hidden.json`) ?? "{}")).toEqual({ ids: ["aaa"] });
  });

  it("publishing the same posts twice changes no post or search file", async () => {
    const { puts, store } = memoryStore();
    const { meta } = memoryMeta();
    const posts = [post("aaa", 1), post("bbb", 2)];
    await publishSnapshot(store, meta, posts, new Date(1000));
    puts.length = 0;
    const again = await publishSnapshot(store, meta, posts, new Date(2000));
    expect(puts.filter((k) => k.startsWith("post/") || k.startsWith("search/"))).toEqual([]);
    expect(again.written).toBe(0);
  });

  it("Rebuild all writes every post and search file again and keeps removed posts hidden", async () => {
    const { files, puts, store } = memoryStore();
    const { meta } = memoryMeta();
    await publishSnapshot(store, meta, [post("aaa", 1), post("bbb", 2)], new Date(1000));
    await publishSnapshot(store, meta, [post("bbb", 2)], new Date(2000));
    puts.length = 0;
    const full = await publishSnapshot(store, meta, [post("bbb", 2)], new Date(3000), { full: true });
    expect(puts).toEqual(expect.arrayContaining(["post/bbb.json", "search/idx/vid.json"]));
    expect(JSON.parse(files.get(`feed/v${full.v}/hidden.json`) ?? "{}")).toEqual({ ids: ["aaa"] });
  });

  it("keeps old versions for 48 hours, then removes their folders", async () => {
    const { files, store } = memoryStore();
    const { meta, versions } = memoryMeta();
    const t0 = 1_800_000_000_000;
    const a = await publishSnapshot(store, meta, [post("aaa", 1)], new Date(t0));
    const b = await publishSnapshot(store, meta, [post("aaa", 1), post("bbb", 2)], new Date(t0 + HOUR));
    expect(files.has(`feed/v${a.v}/new.json`)).toBe(true);
    const c = await publishSnapshot(store, meta, [post("bbb", 2)], new Date(t0 + 50 * HOUR));
    // a stopped being current when b was published, 49 hours ago: gone. b just stopped: kept.
    expect([...files.keys()].some((k) => k.startsWith(`feed/v${a.v}/`))).toBe(false);
    expect(files.has(`feed/v${b.v}/new.json`)).toBe(true);
    expect(files.has(`feed/v${c.v}/new.json`)).toBe(true);
    expect(versions().map((x) => x.v)).toEqual([b.v, c.v]);
  });

  it("does not move visitors to a new version when a versioned file cannot be stored", async () => {
    const { files, store } = memoryStore();
    const { meta } = memoryMeta();
    await publishSnapshot(store, meta, [post("aaa", 1)], new Date(1000));
    const before = files.get("feed/latest.json");
    const broken: FeedStore = {
      ...store,
      put: async (key, body, cache) => {
        if (key.endsWith("/new.json")) throw new Error("storage down");
        await store.put(key, body, cache);
      },
    };
    await expect(publishSnapshot(broken, meta, [post("aaa", 1), post("bbb", 2)], new Date(2000))).rejects.toThrow();
    expect(files.get("feed/latest.json")).toBe(before);
  });

  it("stores the publisher's memory through plain SQL statements", async () => {
    const rows = new Map<string, string>();
    const meta = sqlMetaStore(async (sql, params = []) => {
      if (sql.startsWith("SELECT value")) {
        const value = rows.get(String(params[0]));
        return value === undefined ? [] : [{ value }];
      }
      if (sql.startsWith("INSERT INTO meta")) rows.set(String(params[0]), String(params[1]));
      return [];
    });
    expect(await meta.get("needs_rebuild")).toBeNull();
    await meta.set("needs_rebuild", "1");
    expect(await meta.get("needs_rebuild")).toBe("1");
  });
});

describe("asking Cloudflare Pages for a rebuild", () => {
  const HOOK = "https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/test-hook";
  const START = 1_700_000_000_000;
  const ok = () => vi.fn(async () => new Response("ok", { status: 200 }));

  beforeEach(() => resetRebuildGap());
  afterEach(() => vi.unstubAllEnvs());

  it("does nothing and reports it when no rebuild address is saved", async () => {
    vi.stubEnv("CF_PAGES_DEPLOY_HOOK_URL", "");
    const send = ok();
    expect(await requestPagesRebuild(START, send)).toBe("not_configured");
    expect(send).not.toHaveBeenCalled();
  });

  it("sends at most one request every 60 seconds", async () => {
    vi.stubEnv("CF_PAGES_DEPLOY_HOOK_URL", HOOK);
    const send = ok();
    expect(await requestPagesRebuild(START, send)).toBe("sent");
    expect(await requestPagesRebuild(START + 30_000, send)).toBe("waiting");
    expect(await requestPagesRebuild(START + 59_999, send)).toBe("waiting");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(HOOK, expect.objectContaining({ method: "POST" }));
    expect(await requestPagesRebuild(START + 60_000, send)).toBe("sent");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("never sends to an address that is not a Cloudflare Pages rebuild address", async () => {
    vi.stubEnv("CF_PAGES_DEPLOY_HOOK_URL", "https://example.com/hook");
    const send = ok();
    expect(await requestPagesRebuild(START, send)).toBe("failed");
    expect(send).not.toHaveBeenCalled();
  });

  it("tries again straight away after a failed request", async () => {
    vi.stubEnv("CF_PAGES_DEPLOY_HOOK_URL", HOOK);
    const down = vi.fn(async () => new Response("no", { status: 500 }));
    expect(await requestPagesRebuild(START, down)).toBe("failed");
    expect(await requestPagesRebuild(START + 1000, ok())).toBe("sent");
  });
});
