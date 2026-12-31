// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bucketCorsXml, captureBlocked, CAPTURE_BLOCKED_MESSAGE } from "@/lib/capture-origin";
import { pickTikwmStream, tikwmBody } from "@/lib/tiktok";

const SITE = "https://loopgramchannel.com";
const VIDEO = "https://media.loopgramchannel.com/media/originals/a.mp4";

describe("TikTok import: which stream is saved", () => {
  it("prefers the standard (H.264) stream over the HD one", () => {
    expect(pickTikwmStream({ play: "/std.mp4", hdplay: "/hd.mp4" })).toBe("/std.mp4");
  });
  it("uses the HD stream only when there is no standard one", () => {
    expect(pickTikwmStream({ hdplay: "/hd.mp4" })).toBe("/hd.mp4");
    expect(pickTikwmStream({ play: "", hdplay: "/hd.mp4" })).toBe("/hd.mp4");
    expect(pickTikwmStream({})).toBeUndefined();
    expect(pickTikwmStream(null)).toBeUndefined();
  });
  it("never asks TikWM for HD", () => {
    const body = tikwmBody("https://www.tiktok.com/@a/video/1?x=1&y=2");
    expect(body).not.toContain("hd=");
    expect(new URLSearchParams(body).get("url")).toBe("https://www.tiktok.com/@a/video/1?x=1&y=2");
  });
});

describe("who may upload and capture thumbnails", () => {
  it("opens the bucket to the live site only, never to every website", () => {
    const xml = bucketCorsXml();
    expect(xml.match(/<AllowedOrigin>[^<]*<\/AllowedOrigin>/g)).toEqual([
      `<AllowedOrigin>${SITE}</AllowedOrigin>`,
    ]);
    expect(readFileSync("src/lib/upload.functions.ts", "utf8")).not.toContain("<AllowedOrigin>*");
  });
  it("the owner service accepts the admin page from the live site only", () => {
    const toml = readFileSync("worker/wrangler.toml", "utf8");
    expect(toml.match(/^ADMIN_ORIGIN = (.*)$/m)?.[1]).toBe(`"${SITE}"`);
    expect(toml.toLowerCase()).not.toContain("lovable");
  });
  it("says thumbnail capture is blocked anywhere but the live site", () => {
    expect(CAPTURE_BLOCKED_MESSAGE).toBe("Thumbnail capture works only on loopgramchannel.com");
    expect(captureBlocked(VIDEO, SITE)).toBe(false);
    expect(captureBlocked(VIDEO, "https://example.pages.dev")).toBe(true);
    expect(captureBlocked(VIDEO, "http://localhost:8080")).toBe(true);
    expect(captureBlocked("blob:http://localhost:8080/abc", "http://localhost:8080")).toBe(false);
  });
});
