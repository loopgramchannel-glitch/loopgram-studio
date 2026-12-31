// Pure rules for the /admin upload form (tested in src/test/admin.test.ts).
import { Post, type PostT } from "./posts";
import { tagSlug } from "./search-tokens";
import { ytPostId } from "./youtube-channel";

export const RIGHTS_LABEL = "I own or have licensed this content.";
export const MAX_TAGS = 8;

/** "Music, #Hip Hop dance" -> ["music", "hip", "hop", "dance"]: lowercase, each once, at most 8. */
export function parseTags(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[\s,]+/)) {
    const tag = tagSlug(part);
    if (tag.length >= 2 && !out.includes(tag)) out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** The same video always gets the same post id, so uploading it twice never makes two posts. */
export const uploadPostId = (hash: string) => `up-${hash.slice(0, 24)}`;

/** Why the upload form cannot be sent yet; null when it can. */
export function formProblem(form: { hasFile: boolean; title: string; rights: boolean }): string | null {
  if (!form.hasFile) return "Choose a video first.";
  if (!form.title.trim()) return "Give the video a title.";
  if (!form.rights) return "Tick the box to confirm you own or have licensed this content.";
  return null;
}

export type Imported = {
  videoUrl: string;
  imageUrl: string;
  title: string;
  ratio: number;
  source: string;
  mix?: string;
};
/** The post for a video the importer copied to storage. The same video always gets the same id. */
export function importedPost(video: Imported, now: number): PostT {
  const [from, key = ""] = video.source.split(":");
  const id =
    from === "tiktok" && key ? `tt-${key}` : from === "youtube" && key ? ytPostId(key) : `im-${now}`;
  return Post.parse({
    id,
    title: video.title,
    videoUrl: video.videoUrl,
    imageUrl: video.imageUrl,
    // The importer leaves the shape open only for an ordinary (wide) YouTube video.
    ratio: video.ratio || 16 / 9,
    source: video.source,
    mix: video.mix ?? "",
    published: true,
    createdAt: now,
  });
}

export function uploadPost(input: {
  hash: string;
  duration: number;
  ratio: number;
  title: string;
  description: string;
  tags: string[];
  featured: boolean;
  now: number;
}): PostT {
  return Post.parse({
    id: uploadPostId(input.hash),
    title: input.title,
    text: input.description,
    hash: input.hash,
    duration: Math.min(86400, Math.max(0, input.duration)),
    ratio: Math.min(10, Math.max(0, input.ratio)),
    tags: input.tags.slice(0, MAX_TAGS),
    pinned: input.featured,
    published: true,
    createdAt: input.now,
  });
}
