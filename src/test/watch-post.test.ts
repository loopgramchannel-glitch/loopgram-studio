import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { fetchFeed, fetchPost } from "@/lib/api";
import { appendWatchShorts, loadWatchPost, relatedFirst, watchReel } from "@/lib/watch-post";
import type { PostT } from "@/lib/posts";

vi.mock("@/lib/api", () => ({
  fetchFeed: vi.fn(),
  fetchPost: vi.fn(),
  fetchManifest: vi.fn(),
  fetchArchivePage: vi.fn(),
}));
afterEach(() => vi.clearAllMocks());

const posts = (...ids: string[]) => ids.map((id) => ({ id }) as PostT);
const ids = (list: PostT[]) => list.map((p) => p.id);

describe("related videos", () => {
  it("come first in Up next, in the publisher's order, without the open video or repeats", () => {
    const list = posts("a", "open", "b", "c", "d");
    expect(ids(relatedFirst("open", list, ["d", "b", "d", "open", "removed"]))).toEqual(["d", "b", "a", "c"]);
  });
  it("follow the open Short, which keeps its place in the reel", () => {
    const list = posts("a", "b", "open", "c", "d");
    expect(ids(watchReel(posts("open")[0]!, list, ["d", "a"]))).toEqual(["b", "open", "d", "a", "c"]);
  });
  it("follow an open Short that is not in the current lists", () => {
    expect(ids(watchReel(posts("open")[0]!, posts("a", "b"), ["b"]))).toEqual(["open", "b", "a"]);
  });
});

describe("watch loading", () => {
  it("loads only the selected post, never the full feed", async () => {
    vi.mocked(fetchPost).mockResolvedValue(null);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await expect(loadWatchPost(client, "selected-post")).resolves.toBeNull();
    expect(fetchPost).toHaveBeenCalledWith("selected-post");
    expect(fetchFeed).not.toHaveBeenCalled();
    client.clear();
  });
  it("appends deferred Shorts without moving or duplicating the playing post", () => {
    const post = (id: string) => ({ id }) as PostT;
    const current = [post("playing")];
    const incoming = [post("next"), post("playing"), post("next"), post("last")];
    expect(appendWatchShorts(current, incoming).map((p) => p.id)).toEqual([
      "playing",
      "next",
      "last",
    ]);
    expect(appendWatchShorts(current, current)).toBe(current);
  });
});
