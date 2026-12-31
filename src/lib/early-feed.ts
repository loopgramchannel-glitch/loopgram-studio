// The feed files a page needs start downloading from a tiny script at the very top of the page,
// while the page's code is still on its way. Why: on a slow phone the first pictures used to wait
// for the code, then for each feed file one after another.
// lib/api.ts picks each answer up once (takeEarly); anything missing is fetched as before.
export type EarlyAnswer = { ok: boolean; status: number; data: unknown };
type Held = Record<string, Promise<EarlyAnswer | null>>;

/** Text of the page-start script. Only pages that show the feed ask for anything. */
export function earlyFeedScript(base: string): string {
  return (
    `(function(){try{var p=location.pathname,h=p==="/",t=/^\\/tag\\/([a-z0-9-]{1,30})$/.exec(p),` +
    `m=/^\\/(?:post|shorts)\\/([a-z0-9-]{3,64})$/.exec(p);` +
    `if(!h&&!t&&!m&&p!=="/shorts"&&p!=="/explore")return;` +
    `var E=window.__lgEarly={};` +
    `function g(f){return E[f]=fetch(${JSON.stringify(base)}+"/"+f).then(function(r){` +
    `return r.ok?r.json().then(function(d){return{ok:true,status:r.status,data:d}}):{ok:false,status:r.status,data:null}` +
    `}).catch(function(){return null})}` +
    `if(m)g("post/"+m[1]+".json");` +
    `g("feed/latest.json").then(function(l){var v=l&&l.data&&l.data.v;if(typeof v!=="number")return;` +
    `var d="feed/v"+v+"/";g(d+"hidden.json");` +
    `if(t){g(d+"tags.json");g(d+"tag/"+t[1]+".json");return}` +
    `if(h&&/[?&]tab=featured/.test(location.search)){g(d+"featured.json");return}` +
    `g(d+"new.json");if(h&&/[?&]tab=new/.test(location.search))return;` +
    `if(h)g(d+"featured.json");if(p==="/explore")g(d+"tags.json");` +
    `(function s(k){g(d+"pool/s"+k+".json").then(function(r){` +
    `if(k<4&&r&&r.ok&&r.data&&r.data.length>=100)s(k+1)})})(0)})}catch(e){}})()`
  );
}

/** The answer the page-start script already has for this file, handed out once; else null. */
export async function takeEarly(path: string): Promise<EarlyAnswer | null> {
  if (typeof window === "undefined") return null;
  const held = (window as unknown as { __lgEarly?: Held }).__lgEarly;
  const hit = held?.[path];
  if (!held || !hit) return null;
  delete held[path];
  return hit;
}
