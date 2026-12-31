// @vitest-environment node
// Step 10 and 11 together: what the /admin page sends, answered by the real Worker code.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Post } from "@/lib/posts";

const app = vi.hoisted(() => ({
  studioPosts: vi.fn(),
  studioPostSave: vi.fn(),
  studioPostDelete: vi.fn(),
  adminStatus: vi.fn(),
  adminPublishFeed: vi.fn(),
  adminUploadUrls: vi.fn(),
}));
vi.mock("@/lib/posts.functions", () => app);
vi.mock("@/lib/admin.functions", () => app);
import { appApi, connectAdmin, workerApi } from "@/lib/admin-api";
import { importedPost } from "@/lib/admin-post";

const post = Post.parse({ id: "clip-one", title: "Clip", createdAt: 1 });
const token = vi.fn(async (fresh?: boolean) => (fresh ? "fresh-token" : "old-token"));
type Sent = { url: string; method: string; auth: string; body: unknown };
let sent: Sent[] = [];
function worker(answer: (call: Sent) => [number, unknown]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const call: Sent = {
        url,
        method: init.method ?? "GET",
        auth: new Headers(init.headers).get("authorization") ?? "",
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      };
      sent.push(call);
      const [status, body] = answer(call);
      return new Response(JSON.stringify(body), { status });
    }),
  );
}
beforeEach(() => {
  sent = [];
  for (const f of Object.values(app)) f.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("a publish the Worker does in steps", () => {
  it("keeps asking until the new version is live, never as a second full rebuild", async () => {
    let left = 45;
    worker((c) => {
      if (!c.url.endsWith("/admin/publish")) return [200, { ok: true }];
      left = Math.max(0, left - 20);
      return [200, { ok: true, posts: 65, more: left > 0, left }];
    });
    const api = workerApi(token);
    const seen: number[] = [];
    api.progress = (n) => seen.push(n);
    expect(await api.publish(true)).toEqual({ live: true, posts: 65 });
    expect(sent.map((c) => c.body)).toEqual([{ full: true }, { full: false }, { full: false }]);
    expect(seen).toEqual([25, 5, 0]);
  });
  it("finishes the steps after a save before calling it live", async () => {
    let calls = 0;
    worker(() => [200, { ok: true, more: ++calls < 3, left: 3 - calls }]);
    expect(await workerApi(token).save(post)).toEqual({ live: true, duplicate: false });
    expect(sent.map((c) => c.url.split("/admin/")[1])).toEqual(["posts", "publish", "publish"]);
  });
  it("reports not live when a later step fails", async () => {
    let calls = 0;
    worker(() => (++calls === 1 ? [200, { ok: true, more: true, left: 9 }] : [500, { ok: false, needsRebuild: true }]));
    expect((await workerApi(token).save(post)).live).toBe(false);
  });
});

describe("choosing where Admin saves", () => {
  it("uses the owner Worker when it answers, and sends the sign-in token", async () => {
    worker(() => [200, { ok: true, needsRebuild: false }]);
    expect((await connectAdmin(token)).via).toBe("worker");
    expect(sent[0]).toMatchObject({
      url: "https://admin-api.loopgramchannel.com/admin/session",
      auth: "Bearer old-token",
    });
  });
  it("falls back to the older address of a Worker that was not redeployed yet", async () => {
    worker((c) =>
      c.url.includes("/api/admin/") ? [200, { ok: true, needsRebuild: false }] : [404, { ok: false, error: "Not found." }],
    );
    const api = await connectAdmin(token);
    expect(api.via).toBe("worker");
    await api.setHidden(post, true);
    expect(sent.at(-1)?.url).toBe("https://admin-api.loopgramchannel.com/api/admin/posts/hide");
  });
  it("uses this app when the Worker cannot be reached from the page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect((await connectAdmin(token)).via).toBe("app");
  });
  it("does not go around a Worker that says this is not the owner", async () => {
    worker(() => [403, { ok: false, error: "Not allowed." }]);
    await expect(connectAdmin(token)).rejects.toThrow("Not allowed.");
  });
});

describe("saving through the Worker", () => {
  it("asks once more with a fresh sign-in when the first one expired", async () => {
    worker((c) => (c.auth === "Bearer fresh-token" ? [200, { ok: true }] : [401, { ok: false, error: "x" }]));
    expect(await workerApi(token).save(post)).toMatchObject({ live: true });
    expect(sent).toHaveLength(2);
  });
  it("never repeats or reroutes a change when the connection drops", async () => {
    const fetching = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetching);
    await expect(workerApi(token).remove("clip-one")).rejects.toThrow("Couldn't reach your owner service");
    expect(fetching).toHaveBeenCalledTimes(1);
    expect(app.studioPostDelete).not.toHaveBeenCalled();
  });
  it("reports a stored change whose visitor files failed as saved but not live", async () => {
    worker(() => [500, { ok: false, needsRebuild: true, error: "storage down" }]);
    expect(await workerApi(token).setHidden(post, true)).toMatchObject({ live: false });
  });
  it("passes on the Worker's reason when a change is refused", async () => {
    worker(() => [400, { ok: false, error: "A post needs a title or a video." }]);
    await expect(workerApi(token).save(post)).rejects.toThrow("A post needs a title or a video.");
  });
  it("marks only a new upload as rights-confirmed", async () => {
    worker(() => [200, { ok: true }]);
    await workerApi(token).create(post);
    await workerApi(token).save(post);
    expect(sent.map((c) => c.body)).toEqual([{ post, rights: true }, { post }]);
  });
});

describe("saving through this app", () => {
  it("says a change is not live yet when a rebuild is needed", async () => {
    app.studioPostSave.mockResolvedValue({ ok: true });
    app.adminStatus.mockResolvedValue({ needsRebuild: true });
    expect(await appApi(token).setHidden(post, true)).toEqual({ live: false });
    expect(app.studioPostSave.mock.calls[0]?.[0].data.post.published).toBe(false);
  });
  it("does not call a stored change failed when the follow-up question fails", async () => {
    app.studioPostSave.mockResolvedValue({ ok: true });
    app.adminStatus.mockRejectedValue(new Error("offline"));
    expect(await appApi(token).save(post)).toEqual({ live: true });
  });
});

describe("imported videos", () => {
  const video = { videoUrl: "https://m.example.com/a.mp4", imageUrl: "", title: "T", ratio: 0.5625 };
  it("become a published post with one fixed id per TikTok or YouTube video", () => {
    const tiktok = importedPost({ ...video, source: "tiktok:7720023685943299341", mix: "mabc" }, 5);
    expect(tiktok).toMatchObject({ id: "tt-7720023685943299341", published: true, videoUrl: video.videoUrl });
    const a = importedPost({ ...video, source: "youtube:dQw4w9WgXcQ" }, 5);
    expect(a.id).toBe(importedPost({ ...video, source: "youtube:dQw4w9WgXcQ" }, 99).id);
  });
  it("count as wide when an ordinary YouTube video comes without a shape", () => {
    expect(importedPost({ ...video, ratio: 0, source: "youtube:dQw4w9WgXcQ" }, 5).ratio).toBeGreaterThan(1);
  });
});
