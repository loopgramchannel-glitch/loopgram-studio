// What the /admin page saves through. First choice: the owner's own Worker (worker/). Where the
// page cannot reach it (not deployed, or this website is not in its ADMIN_ORIGIN), the same
// actions run through this app's owner functions. The choice is made once, before any change, so
// a save is never sent twice.
import { adminPublishFeed, adminStatus, adminUploadUrls } from "./admin.functions";
import { timeoutSignal } from "./browser-safe";
import { ADMIN_API_BASE } from "./env";
import type { PostT } from "./posts";
import { studioPostDelete, studioPosts, studioPostSave } from "./posts.functions";

export type UploadLink = { name: string; url: string; headers: Record<string, string> };
/** `live` false: the change is stored, but the visitor files still need "Rebuild all". */
export type Saved = { live: boolean; duplicate?: boolean };
export type Token = (fresh?: boolean) => Promise<string>;

export type AdminApi = {
  via: "worker" | "app";
  needsRebuild(): Promise<boolean>;
  posts(): Promise<PostT[]>;
  uploadLinks(hash: string): Promise<UploadLink[]>;
  /** A new video from this page; the rights box was ticked. */
  create(post: PostT): Promise<Saved>;
  /** Edits a post, or adds an imported one. */
  save(post: PostT): Promise<Saved>;
  setHidden(post: PostT, hidden: boolean): Promise<Saved>;
  setFeatured(post: PostT, featured: boolean): Promise<Saved>;
  remove(id: string): Promise<Saved>;
  publish(full: boolean): Promise<Saved & { posts: number }>;
  /** Set by the page: called with the files still waiting while a publish runs in steps, then 0. */
  progress?: (left: number) => void;
};

/** The Worker could not be reached from this page at all (as opposed to answering "no"). */
export class WorkerUnreachable extends Error {
  constructor() {
    super("Couldn't reach your owner service. Check your connection and try again.");
  }
}

/** The Worker's address, then the one copies deployed before 2026-12-27 answer instead. */
const PREFIXES = ["/admin/", "/api/admin/"] as const;
type Prefix = (typeof PREFIXES)[number];

/** The Worker answered "no", with this status. */
export class WorkerRefused extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
const SHORT_MS = 10_000;
/** Saving also rewrites the visitor files, which takes a while with many posts. */
const LONG_MS = 120_000;
/** Each step writes at most 20 files; this many steps cover far more than any real library. */
const MAX_STEPS = 5000;

type Answer = Record<string, unknown> & { ok?: unknown };

async function send(
  route: string,
  token: Token,
  body?: Record<string, unknown>,
): Promise<Answer> {
  const once = async (fresh: boolean) => {
    const auth = await token(fresh);
    try {
      return await fetch(ADMIN_API_BASE + route, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: `Bearer ${auth}`,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: timeoutSignal(body ? LONG_MS : SHORT_MS),
      });
    } catch {
      throw new WorkerUnreachable();
    }
  };
  let response = await once(false);
  // An expired sign-in is refused before anything happens, so asking again is safe.
  if (response.status === 401) response = await once(true);
  const answer = (await response.json().catch(() => null)) as Answer | null;
  if (!answer || typeof answer !== "object") throw new Error("The owner service gave no answer. Try again.");
  // Stored, but the visitor files were not rewritten: a success with a warning, not a failure.
  if (answer.ok !== true && answer["needsRebuild"] !== true)
    throw new WorkerRefused(
      typeof answer["error"] === "string" ? answer["error"] : "Something went wrong.",
      response.status,
    );
  return answer;
}

export function workerApi(token: Token, prefix: Prefix = "/admin/"): AdminApi {
  const ask = (path: string, auth: Token, body?: Record<string, unknown>) =>
    send(prefix + path, auth, body);
  // The Worker writes the visitor files a few at a time. While it answers `more`, the new
  // version is not live yet, so "publish" is asked again (never as a full rebuild) until it is.
  const finish = async (first: Answer): Promise<Answer> => {
    let last = first;
    for (let step = 0; last["more"] === true; step++) {
      if (step >= MAX_STEPS) throw new Error("Publishing is taking too long. Press Publish Feed to continue.");
      api.progress?.(Number(last["left"] ?? 0));
      last = await ask("publish", token, { full: false });
    }
    if (first["more"] === true) api.progress?.(0);
    return last;
  };
  const change = async (path: string, body: Record<string, unknown>): Promise<Saved> => {
    const first = await ask(path, token, body);
    const last = await finish(first);
    return { live: last.ok === true && last["more"] !== true, duplicate: first["duplicate"] === true };
  };
  const api: AdminApi = {
    via: "worker",
    needsRebuild: async () => (await ask("session", token))["needsRebuild"] === true,
    posts: async () => {
      const { posts } = await ask("posts", token);
      return Array.isArray(posts) ? (posts as PostT[]) : [];
    },
    uploadLinks: async (hash) => {
      const { files } = await ask("upload-url", token, { hash });
      return Array.isArray(files) ? (files as UploadLink[]) : [];
    },
    create: (post) => change("posts", { post, rights: true }),
    save: (post) => change("posts", { post }),
    setHidden: (post, hidden) => change("posts/hide", { id: post.id, hidden }),
    setFeatured: (post, featured) => change("posts/feature", { id: post.id, featured }),
    remove: (id) => change("posts/delete", { id }),
    publish: async (full) => {
      const answer = await finish(await ask("publish", token, { full }));
      return { live: answer.ok === true, posts: Number(answer["posts"] ?? 0) };
    },
  };
  return api;
}

/** The same actions through this app's own server. */
export function appApi(token: Token): AdminApi {
  const rebuildNeeded = async () => (await adminStatus({ data: { token: await token() } })).needsRebuild;
  // Asked after the change is stored, so a failed question must not look like a failed save.
  const live = () => rebuildNeeded().then((needed) => !needed, () => true);
  const save = async (post: PostT): Promise<Saved> => {
    await studioPostSave({ data: { token: await token(), post } });
    return { live: await live() };
  };
  return {
    via: "app",
    needsRebuild: rebuildNeeded,
    posts: async () => studioPosts({ data: { token: await token() } }),
    uploadLinks: async (hash) =>
      (await adminUploadUrls({ data: { token: await token(), hash } })).files,
    create: save,
    save,
    setHidden: (post, hidden) => save({ ...post, published: !hidden }),
    setFeatured: (post, featured) => save({ ...post, pinned: featured }),
    remove: async (id) => {
      await studioPostDelete({ data: { token: await token(), id } });
      return { live: await live() };
    },
    publish: async (full) => {
      const answer = await adminPublishFeed({ data: { token: await token(), full } });
      if (!answer.ok && answer.reason === "not_configured")
        throw new Error("Publishing isn't set up: the storage keys are missing.");
      return answer.ok ? { live: true, posts: answer.posts } : { live: false, posts: 0 };
    },
  };
}

/** The Worker when this page can reach it, otherwise this app. A refusal (not the owner) is an error. */
export async function connectAdmin(token: Token): Promise<AdminApi> {
  // Asking who is signed in changes nothing, so trying the older address after a 404 is safe.
  for (const prefix of PREFIXES) {
    const worker = workerApi(token, prefix);
    try {
      await worker.needsRebuild();
      return worker;
    } catch (e) {
      if (e instanceof WorkerUnreachable) break;
      if (!(e instanceof WorkerRefused && e.status === 404 && prefix === "/admin/")) throw e;
    }
  }
  return appApi(token);
}
