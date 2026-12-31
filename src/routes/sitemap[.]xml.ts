import { createFileRoute } from "@tanstack/react-router";
import type { PostT } from "@/lib/posts";
import { sitemapXml } from "@/lib/seo";

const MAX_ARCHIVE_PAGES = 480;

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        // Same static feed files visitors read; no database call.
        const { fetchArchivePage, fetchFeed, fetchManifest, fetchTags } = await import("@/lib/api");
        const [feed, manifest, tags] = await Promise.all([fetchFeed(), fetchManifest(), fetchTags()]);
        // Older videos live in archive pages: every one of them is listed too, five files at a time.
        const pages = Math.min(manifest?.archivePages ?? 0, MAX_ARCHIVE_PAGES);
        const older: PostT[] = [];
        for (let k = 0; k < pages; k += 5) {
          const batch = Array.from({ length: Math.min(5, pages - k) }, (_, i) => fetchArchivePage(k + i));
          older.push(...(await Promise.all(batch)).flat());
        }
        const xml = sitemapXml([...feed, ...older], {
          tags: tags.map((t) => t.tag),
          ...(manifest?.updatedAt ? { updatedAt: manifest.updatedAt } : {}),
        });
        return new Response(xml, {
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=600",
          },
        });
      },
    },
  },
});
