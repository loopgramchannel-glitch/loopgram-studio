import type { QueryClient } from "@tanstack/react-query";
import { postQuery } from "./posts-query";
import type { PostT } from "./posts";

/** Only the selected post blocks SSR; the feed is requested after hydration. */
export function loadWatchPost(client: QueryClient, id: string) {
  return client.ensureQueryData(postQuery(id));
}

/**
 * Up next: the videos the publisher listed as related (newest with a shared tag first), then the
 * rest in the order given. The open video itself is left out.
 */
export function relatedFirst(id: string, list: PostT[], related: string[]): PostT[] {
  const byId = new Map(list.map((post) => [post.id, post]));
  byId.delete(id);
  const first = related.flatMap((rid) => {
    const post = byId.get(rid);
    byId.delete(rid);
    return post ? [post] : [];
  });
  return [...first, ...byId.values()];
}

/** The Shorts reel for an open video: it keeps its place in the list, and its related videos follow it. */
export function watchReel(post: PostT, list: PostT[], related: string[]): PostT[] {
  const at = list.findIndex((p) => p.id === post.id);
  if (at < 0) return [post, ...relatedFirst(post.id, list, related)];
  const before = list.slice(0, at).filter((p) => !related.includes(p.id));
  const kept = new Set(before.map((p) => p.id));
  const after = relatedFirst(post.id, list, related).filter((p) => !kept.has(p.id));
  return [...before, post, ...after];
}

/** Keep existing swipe indices stable when deferred recommendations arrive. */
export function appendWatchShorts(current: PostT[], incoming: PostT[]): PostT[] {
  const seen = new Set(current.map((post) => post.id));
  const extra = incoming.filter((post) => {
    if (seen.has(post.id)) return false;
    seen.add(post.id);
    return true;
  });
  return extra.length ? [...current, ...extra] : current;
}
