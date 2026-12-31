// Browser-safe Google SEO helpers: absolute URLs, sitemap XML and JSON-LD.
import type { PostT } from "./posts";
import { parseVideoSource } from "./video-source";

export const SITE_URL = "https://loopgramchannel.com";
export const abs = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
const httpsOnly = (u?: string) => (u && /^https:\/\//i.test(u) ? u : "");

export const STATIC_PATHS = [
  "/",
  "/shorts",
  "/explore",
  "/about",
  "/privacy",
  "/terms",
  "/dmca",
  "/contact",
];

export function postThumb(p: Pick<PostT, "imageUrl" | "videoUrl">): string {
  return (
    httpsOnly(p.imageUrl) || httpsOnly(p.videoUrl ? parseVideoSource(p.videoUrl).thumb : undefined)
  );
}

const SITEMAP_MAX = 49_000;
const MAX_DURATION = 28_800;
/** A real date as text; empty for a missing or zero time (never 1970-01-01). */
const isoDate = (ms: number) => (Number.isFinite(ms) && ms > 86_400_000 ? new Date(ms).toISOString() : "");
const directFile = (u?: string) => {
  const url = httpsOnly(u);
  return url && /\.mp4(\?|$)/i.test(url) ? url : "";
};

export type SitemapExtra = {
  /** Topics that have their own page (/tag/<topic>). */
  tags?: string[];
  /** When the feed was last published: the date given for Home and the list pages. */
  updatedAt?: string;
};

/** sitemap.xml with video extensions: published posts only, each address once. */
export function sitemapXml(posts: PostT[], extra: SitemapExtra = {}): string {
  const seen = new Set<string>();
  const live = posts
    .filter((p) => p.published && !seen.has(p.id) && (seen.add(p.id), true))
    .slice(0, SITEMAP_MAX);
  const published = isoDate(Date.parse(extra.updatedAt ?? ""));
  const fresh = new Set(["/", "/shorts", "/explore"]);
  const statics = STATIC_PATHS.map(
    (p) =>
      `<url><loc>${esc(abs(p))}</loc>${published && fresh.has(p) ? `<lastmod>${published}</lastmod>` : ""}</url>`,
  );
  const topics = [...new Set(extra.tags ?? [])]
    .filter((t) => /^[a-z0-9-]{1,30}$/.test(t))
    .slice(0, 30)
    .map(
      (t) =>
        `<url><loc>${esc(abs(`/tag/${t}`))}</loc>${published ? `<lastmod>${published}</lastmod>` : ""}</url>`,
    );
  const items = live.map((p) => {
    const thumb = postThumb(p);
    const title = p.title || "LoopgramChannel video";
    const desc = (p.text || title).replace(/\s+/g, " ").slice(0, 2000);
    const when = isoDate(p.createdAt);
    const file = directFile(p.videoUrl);
    const seconds = Math.round(p.duration);
    const video = thumb
      ? `<video:video><video:thumbnail_loc>${esc(thumb)}</video:thumbnail_loc><video:title>${esc(title.slice(0, 100))}</video:title><video:description>${esc(desc)}</video:description>${
          file
            ? `<video:content_loc>${esc(file)}</video:content_loc>`
            : p.videoUrl
              ? `<video:player_loc>${esc(abs(`/post/${p.id}`))}</video:player_loc>`
              : ""
        }${seconds >= 1 && seconds <= MAX_DURATION ? `<video:duration>${seconds}</video:duration>` : ""}${
          when ? `<video:publication_date>${when}</video:publication_date>` : ""
        }</video:video>`
      : "";
    return `<url><loc>${esc(abs(`/post/${p.id}`))}</loc>${when ? `<lastmod>${when}</lastmod>` : ""}${video}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${[...statics, ...topics, ...items].join("")}</urlset>`;
}

/** schema.org VideoObject for one watch page (null when Google's required thumbnail is missing). */
export function videoJsonLd(p: PostT | null | undefined) {
  if (!p) return null;
  const thumb = postThumb(p);
  if (!thumb) return null;
  const name = p.title || "LoopgramChannel video";
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name,
    description: (p.text || name).replace(/\s+/g, " ").slice(0, 500),
    thumbnailUrl: [thumb],
    uploadDate: new Date(p.createdAt).toISOString(),
    url: abs(`/post/${p.id}`),
    embedUrl: abs(`/post/${p.id}`),
    ...(httpsOnly(p.videoUrl) && /\.(mp4|m3u8)(\?|$)/i.test(p.videoUrl)
      ? { contentUrl: p.videoUrl }
      : {}),
    publisher: {
      "@type": "Organization",
      name: "LoopgramChannel",
      logo: { "@type": "ImageObject", url: abs("/icon-512.png") },
    },
  };
}

export const siteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "LoopgramChannel",
  url: abs("/"),
  potentialAction: {
    "@type": "SearchAction",
    target: `${abs("/search")}?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};
