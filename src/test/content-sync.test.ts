import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { checkForUpdate, fetchFeed, resetStaticCache, searchLocal } from "@/lib/api";
import { syncOnce } from "@/lib/feed-sync";
import { matchEntries, searchText, tokenize } from "@/lib/search-tokens";
import { buildSnapshot } from "@/lib/static-feed";
import type { PostT } from "@/lib/posts";

const item = (id: string, title: string) => ({
  id,
  kind: "video",
  title,
  tags: [],
  duration: 10,
  hash: "",
  thumb: "https://img.example.com/a.jpg",
  createdAt: "2026-01-01T00:00:00.000Z",
  featured: false,
  src: "https://media.example.com/a.mp4",
});

/** A tiny media address: files by path, changed by the test to act as a new publish. */
let files: Record<string, unknown> = {};
const publish = (v: number, list: unknown[], hidden: string[] = []) => {
  files = {
    "feed/latest.json": { v, updatedAt: `2026-01-01T00:00:0${v}.000Z`, archivePages: 0 },
    [`feed/v${v}/new.json`]: list,
    [`feed/v${v}/pool/s0.json`]: list,
    [`feed/v${v}/hidden.json`]: { ids: hidden },
  };
};

beforeEach(() => {
  resetStaticCache();
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = new URL(url, "https://x.test").pathname.replace(/^\/(__media\/)?/, "");
      const hit = Object.keys(files).find((k) => path.endsWith(k));
      return hit
        ? new Response(JSON.stringify(files[hit]), { status: 200 })
        : new Response("", { status: 404 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("an open page follows what the owner publishes", () => {
  it("shows a newly published video without a reload", async () => {
    publish(1, [item("first-1", "First")]);
    expect((await fetchFeed()).map((p) => p.id)).toEqual(["first-1"]);
    expect(await checkForUpdate()).toBe(false);
    publish(2, [item("second-2", "Second"), item("first-1", "First")]);
    expect(await checkForUpdate()).toBe(true);
    expect((await fetchFeed()).map((p) => p.id)).toEqual(["second-2", "first-1"]);
  });
  it("drops a deleted video and shows an edited title", async () => {
    publish(1, [item("first-1", "First"), item("gone-22", "Gone")]);
    await fetchFeed();
    publish(2, [item("first-1", "First, renamed")], ["gone-22"]);
    expect(await checkForUpdate()).toBe(true);
    const list = await fetchFeed();
    expect(list.map((p) => p.id)).toEqual(["first-1"]);
    expect(list[0]?.title).toBe("First, renamed");
  });
  it("reloads the lists on screen when a newer feed is found", async () => {
    publish(1, [item("first-1", "First")]);
    const qc = new QueryClient();
    await qc.fetchQuery({ queryKey: ["posts"], queryFn: () => fetchFeed() });
    qc.setQueryData(["studio", "posts"], "owner");
    expect(await syncOnce(qc)).toBe(false);
    publish(2, [item("second-2", "Second")]);
    expect(await syncOnce(qc)).toBe(true);
    expect(qc.getQueryState(["posts"])?.isInvalidated).toBe(true);
    expect(qc.getQueryState(["studio", "posts"])?.isInvalidated).toBe(false);
  });
});

describe("search covers descriptions and hashtags, never removed videos", () => {
  const post = (o: Partial<PostT>): PostT => ({
    id: "abc-1",
    title: "Morning run",
    text: "",
    videoUrl: "https://media.example.com/a.mp4",
    imageUrl: "https://img.example.com/a.jpg",
    category: "",
    ratio: 1.7,
    hash: "",
    duration: 10,
    tags: [],
    source: "",
    mix: "",
    pinned: false,
    published: true,
    createdAt: 1_700_000_000_000,
    ...o,
  });
  it("finds a video by a word that is only in its description", () => {
    const entry = { title: "Morning run", tags: [], text: searchText("Filmed in   Zanzibar #sunrise") };
    expect(matchEntries([entry], tokenize("zanzibar"))).toHaveLength(1);
    expect(matchEntries([entry], tokenize("sunrise"))).toHaveLength(1);
    expect(matchEntries([entry], tokenize("nairobi"))).toHaveLength(0);
  });
  it("the publisher files a video under the words of its description", () => {
    const snap = buildSnapshot([post({ text: "Filmed in Zanzibar" })], 1, new Date(1_700_000_100_000));
    expect(snap.shards.map((f) => f.key)).toContain("search/idx/zan.json");
  });
  it("leaves hidden videos out of the search files and out of results", async () => {
    const snap = buildSnapshot([post({ published: false, text: "Filmed in Zanzibar" })], 1, new Date(1_700_000_100_000));
    expect(snap.shards).toHaveLength(0);
    publish(1, [], ["gone-22"]);
    files["search/idx/gon.json"] = { pages: 1, items: [{ id: "gone-22", title: "Gone video", thumb: "", tags: [] }] };
    expect(await searchLocal("gone")).toEqual([]);
  });
});
