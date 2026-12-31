import { toast } from "sonner";
import { copyPlain } from "./browser-safe";
export type SharePayload = { title?: string; text?: string; url: string };

export async function copyText(payload: string) {
  if (await copyPlain(payload)) toast.success("Link copied");
  else toast("Copy this link", { description: payload, duration: 10000 });
}

/** Phone's own share menu; if blocked or missing, copies the link instead. */
export async function nativeShare(p: SharePayload) {
  const data: ShareData = {
    url: p.url,
    ...(p.title ? { title: p.title } : {}),
    ...(p.text ? { text: p.text } : {}),
  };
  try {
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      await navigator.share(data);
      return;
    }
    if (navigator.share) {
      await navigator.share({ url: p.url });
      return;
    }
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") return; // user closed the menu
  }
  await copyText(p.url);
}

/** Share a link: the phone's own share menu, or "link copied" where there is none. No counters. */
export async function shareLink(opts: SharePayload) {
  await nativeShare(opts);
}
