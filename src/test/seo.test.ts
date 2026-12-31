import { describe, it, expect } from "vitest";
import { sitemapXml, videoJsonLd } from "@/lib/seo";
import type { PostT } from "@/lib/posts";

const post = (o: Partial<PostT> = {}): PostT => ({
  id: "abc-1",
  title: "Cat & dog",
  text: "Funny",
  videoUrl: "https://media.loopgramchannel.com/a.mp4",
  imageUrl: "https://media.loopgramchannel.com/a.jpg",
  category: "",
  ratio: 0,
  hash: "",
  duration: 0,
  tags: [],
  source: "",
  mix: "",
  pinned: false,
  published: true,
  createdAt: 1700000000000,
  ...o,
});

describe("Google SEO", () => {
  it("sitemap lists published videos with absolute URLs", () => {
    const xml = sitemapXml([post()]);
    expect(xml).toContain("<loc>https://loopgramchannel.com/post/abc-1</loc>");
    expect(xml).toContain("<video:title>Cat &amp; dog</video:title>");
  });
  it("sitemap excludes unpublished videos", () => {
    expect(sitemapXml([post({ published: false })])).not.toContain("/post/abc-1");
  });
  it("VideoObject has Google's required fields", () => {
    const ld = videoJsonLd(post())!;
    expect(ld["@type"]).toBe("VideoObject");
    expect(ld.thumbnailUrl).toEqual(["https://media.loopgramchannel.com/a.jpg"]);
    expect(ld.uploadDate).toBe("2023-11-14T22:13:20.000Z");
  });
  it("no VideoObject without a thumbnail", () => {
    expect(videoJsonLd(post({ imageUrl: "", videoUrl: "" }))).toBeNull();
  });
});

describe("sitemap rules", () => {
  it("lists every video once, even when two lists hold it", () => {
    const xml = sitemapXml([post(), post(), post({ id: "old-9" })]);
    expect(xml.match(/<loc>https:\/\/loopgramchannel\.com\/post\/abc-1<\/loc>/g)).toHaveLength(1);
    expect(xml).toContain("/post/old-9</loc>");
  });
  it("never prints a 1970 date for a video without one", () => {
    const xml = sitemapXml([post({ createdAt: 0 })]);
    expect(xml).not.toContain("1970");
    expect(xml).not.toContain("<lastmod>");
  });
  it("gives the direct video file and its length", () => {
    const xml = sitemapXml([post({ videoUrl: "https://media.example.com/a.mp4", duration: 42.4 })]);
    expect(xml).toContain("<video:content_loc>https://media.example.com/a.mp4</video:content_loc>");
    expect(xml).toContain("<video:duration>42</video:duration>");
    expect(xml).not.toContain("<video:player_loc>");
  });
  it("lists topic pages, at most 30", () => {
    const tags = Array.from({ length: 40 }, (_, i) => `topic-${i}`);
    const xml = sitemapXml([], { tags, updatedAt: "2026-12-31T10:00:00.000Z" });
    expect(xml).toContain("<loc>https://loopgramchannel.com/tag/topic-0</loc>");
    expect(xml.match(/\/tag\//g)).toHaveLength(30);
    expect(xml).toContain("<lastmod>2026-12-31T10:00:00.000Z</lastmod>");
  });
});
