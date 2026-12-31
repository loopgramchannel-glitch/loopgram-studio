// The second ad network for Shorts and the Home video (HilltopAds, VAST 3.0, one shared link). It is asked only when ExoClick has
// delivered no ad. Kept in a file without imports so the site's security rules can read it too.
export const SHORTS_BACKUP_URL =
  "https://windy-imagination.com/d.mBFqz/d/GrNXvaZaGKUz/IeAmg9HuLZrUjlfkDPLTIce4/MeDdAJ1XNvT-cptnNwz-gTwnMRDZUa2lMGQ-";

/** A backup link as it may be saved: an https address without spaces or quotes, or nothing. */
export const BACKUP_LINK = /^(https:\/\/[^\s"'<>]{4,600})?$/;

/** "https://host" of a link, or "" when it is not an https address. */
export function linkOrigin(link: string): string {
  const m = /^https:\/\/[a-z0-9.-]+(?::\d+)?(?=\/|$)/i.exec(link.trim());
  return m ? m[0].toLowerCase() : "";
}
