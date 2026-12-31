// Read-only: lists the live videos stored as H.265 (HEVC), which many phones and browsers play as
// sound over a black picture. Changes nothing. Run: bun scripts/list-h265.ts [output.md]
import { writeFileSync } from "node:fs";

const BASE = process.env["VITE_MEDIA_BASE"] ?? "https://media.loopgramchannel.com";
type Item = { id: string; title: string; src?: string };
const json = async (path: string) => {
  const r = await fetch(`${BASE}/${path}`);
  if (!r.ok) return null;
  const d = (await r.json()) as unknown;
  return (Array.isArray(d) ? d : ((d as { items?: unknown[] })?.items ?? [])) as Item[];
};
const bytes = async (url: string, range: string) => {
  const r = await fetch(url, { headers: { Range: range } });
  return r.ok ? new TextDecoder("latin1").decode(await r.arrayBuffer()) : "";
};
const codecOf = (s: string) =>
  /hvc1|hev1/.test(s) ? "H.265" : /avc1|avc3/.test(s) ? "H.264" : "";

const latest = (await (await fetch(`${BASE}/feed/latest.json?t=${Date.now()}`)).json()) as {
  v: number;
  archivePages: number;
  archiveRevs: Record<string, number>;
};
const lists = [await json(`feed/v${latest.v}/new.json`)];
for (let k = 0; k < 5; k++) lists.push(await json(`feed/v${latest.v}/pool/s${k}.json`));
for (let k = 0; k < latest.archivePages; k++)
  lists.push(await json(`archive/p${k}.r${latest.archiveRevs[String(k)] ?? 1}.json`));
const posts = new Map<string, Item>();
for (const l of lists) for (const p of l ?? []) if (p?.id && !posts.has(p.id)) posts.set(p.id, p);

const rows: { id: string; title: string; codec: string }[] = [];
let files = 0;
for (const p of posts.values()) {
  if (!p.src || !/\.mp4($|\?)/i.test(p.src)) continue;
  files++;
  // The codec name sits in the file's index, which is at the start or at the end.
  const codec =
    codecOf(await bytes(p.src, "bytes=0-262143")) ||
    codecOf(await bytes(p.src, "bytes=-786432")) ||
    "unknown";
  if (codec !== "H.264") rows.push({ id: p.id, title: p.title, codec });
}
const out = [
  `# Videos that are not H.264 (checked ${new Date().toISOString()})`,
  "",
  `${posts.size} posts in the live feed, ${files} stored video files checked, ${rows.length} listed below.`,
  "",
  "| # | Post id | Codec | Title |",
  "| --- | --- | --- | --- |",
  ...rows.map((r, i) => `| ${i + 1} | ${r.id} | ${r.codec} | ${r.title.replace(/\|/g, "/").slice(0, 90)} |`),
  "",
].join("\n");
console.log(out);
if (process.argv[2]) writeFileSync(process.argv[2], out);
