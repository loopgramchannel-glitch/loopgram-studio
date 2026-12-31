// Reading a picture out of a video on the media address needs the bucket's permission (CORS),
// and the bucket answers only the live site. Anywhere else the capture fails; say so plainly.
import { SITE_URL } from "./seo";

export const CAPTURE_BLOCKED_MESSAGE = "Thumbnail capture works only on loopgramchannel.com";

/** True when `src` is a remote video and this page is not the live site. Local files always work. */
export function captureBlocked(
  src: string,
  pageOrigin: string = typeof location === "undefined" ? SITE_URL : location.origin,
): boolean {
  if (!/^https?:/i.test(src)) return false;
  try {
    if (new URL(src).origin === pageOrigin) return false;
  } catch {
    return false;
  }
  return pageOrigin !== SITE_URL;
}

/** The bucket's browser-access rule: the live site only, never every website. */
export const bucketCorsXml = (origin: string = SITE_URL) =>
  `<?xml version="1.0" encoding="UTF-8"?><CORSConfiguration><CORSRule><AllowedOrigin>${origin}</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedMethod>PUT</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader><ExposeHeader>Content-Length</ExposeHeader><ExposeHeader>Content-Range</ExposeHeader><ExposeHeader>Accept-Ranges</ExposeHeader><MaxAgeSeconds>86400</MaxAgeSeconds></CORSRule></CORSConfiguration>`;
