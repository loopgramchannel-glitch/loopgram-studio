// @vitest-environment node
// Step 13: what a visitor without a connection gets, using the real public/sw.js.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, expect, it, vi } from "vitest";

type Handler = (event: Record<string, unknown>) => void;
let handlers: Record<string, Handler>;
let stored: Map<string, Response>;
const net = vi.fn<(url: string) => Promise<Response>>();
const at = (r: string | { url: string }) =>
  (typeof r === "string" ? r : r.url).replace("https://loopgramchannel.com", "");

beforeEach(async () => {
  handlers = {};
  stored = new Map();
  net.mockReset().mockImplementation(async (url) => new Response(`page ${url}`));
  const cache = {
    put: async (r: string, body: Response) => void stored.set(at(r), body),
    match: async (r: string) => stored.get(at(r))?.clone(),
    addAll: async (list: string[]) => {
      for (const url of list) stored.set(url, await net(url));
    },
  };
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: {
      addEventListener: (name: string, run: Handler) => (handlers[name] = run),
      skipWaiting: () => {},
      clients: { claim: () => {} },
    },
    caches: { open: async () => cache, match: cache.match, keys: async () => [], delete: async () => true },
    fetch: (r: string | { url: string }) => net(at(r)),
    location: { origin: "https://loopgramchannel.com" },
    URL,
    Response,
    Promise,
  });
});

/** Runs an event and everything it asked the browser to wait for. */
async function fire(name: string, event: Record<string, unknown> = {}) {
  const waits: Promise<unknown>[] = [];
  let answer: Promise<Response> | undefined;
  handlers[name]?.({
    ...event,
    waitUntil: (p: Promise<unknown>) => waits.push(p),
    respondWith: (p: Promise<Response>) => (answer = p),
  });
  const response = await answer;
  await Promise.all(waits);
  return response;
}
const open = (path: string) =>
  fire("fetch", { request: { url: `https://loopgramchannel.com${path}`, method: "GET", mode: "navigate" } });

it("shows the saved Home, and the page frame for any other address, without a connection", async () => {
  await fire("install");
  net.mockRejectedValue(new TypeError("offline"));
  expect(await (await open("/"))?.text()).toBe("page /");
  expect(await (await open("/shorts"))?.text()).toBe("page /app-frame.html");
});
it("shows the offline page when the site itself was never saved", async () => {
  await fire("install");
  for (const path of ["/", "/app-frame.html"]) stored.delete(path);
  net.mockRejectedValue(new TypeError("offline"));
  for (const path of ["/", "/shorts"])
    expect(await (await open(path))?.text()).toBe("page /offline.html");
});
it("never saves another page or a failed answer as Home", async () => {
  await fire("install");
  await open("/post/some-video");
  net.mockResolvedValue(new Response("broken", { status: 500 }));
  await open("/");
  expect(await stored.get("/")?.clone().text()).toBe("page /");
});
