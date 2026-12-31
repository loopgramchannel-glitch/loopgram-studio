import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADS_OFF,
  AdSettings,
  adsFor,
  feedAdAt,
  feedAdAtEnd,
  nextShortsSlot,
  shortsSlotToAsk,
  parseAdFile,
  publicAdFile,
  sha256Hex,
  isOwnerBrowser,
  markOwner,
  type AdFile,
} from "@/lib/ad-config";
import { loadVideoAd, mergeAds, parseVast } from "@/lib/video-ad";
import { linkOrigin, SHORTS_BACKUP_URL } from "@/lib/ad-backup";
import { CONTENT_SECURITY_POLICY } from "../../scripts/pages-output";
import { ADS_FILE } from "@/lib/ad-config";

const ALL_ON: AdFile = { ...ADS_OFF, on: true, home: true, shorts: true, explore: true, ownerHash: "" };

describe("the owner's ad rules", () => {
  it("starts with every switch off and the owner's five zones filled in", () => {
    expect(ADS_OFF).toMatchObject({ on: false, home: false, shorts: false, explore: false });
    expect(ADS_OFF).toMatchObject({
      shortsVideo: "6147432",
      homeVideo: "6147436",
      exploreVideo: "6147440",
      homeNative: "6147444",
      exploreNative: "6147448",
      shortsEvery: 8,
      feedEvery: 12,
    });
  });

  it("visitors and signed-in users see ads; the owner never does", () => {
    expect(adsFor("home", ALL_ON, false)).toEqual({
      video: "6147436",
      native: "6147444",
      backup: SHORTS_BACKUP_URL,
      every: 12,
    });
    expect(adsFor("shorts", ALL_ON, false)).toEqual({
      video: "6147432",
      native: "",
      backup: SHORTS_BACKUP_URL,
      every: 8,
    });
    expect(adsFor("explore", ALL_ON, false)).toEqual({ video: "6147440", native: "6147448", backup: "", every: 12 });
    for (const place of ["home", "shorts", "explore"] as const) expect(adsFor(place, ALL_ON, true)).toBeNull();
  });

  it("main switch off means no ads anywhere, whatever the place switches say", () => {
    for (const place of ["home", "shorts", "explore"] as const)
      expect(adsFor(place, { ...ALL_ON, on: false }, false)).toBeNull();
  });

  it("each place has its own switch", () => {
    const file = { ...ALL_ON, shorts: false };
    expect(adsFor("shorts", file, false)).toBeNull();
    expect(adsFor("home", file, false)).not.toBeNull();
    expect(adsFor("explore", file, false)).not.toBeNull();
  });

  it("Data Saver never hides ads: the ad hook does not read it", () => {
    const hook = readFileSync("src/hooks/useAds.ts", "utf8");
    expect(hook).not.toMatch(/savingData|dataSaverOn|saveData/);
    expect(adsFor.length).toBe(3);
  });

  it("a missing or broken ad file means no ads", () => {
    expect(adsFor("home", null, false)).toBeNull();
    for (const bad of [null, "x", 5, [], { on: "yes" }])
      expect(adsFor("home", parseAdFile(bad), false)).toBeNull();
  });

  it("Home: sponsored video in the third place, a sponsored card every 12 videos", () => {
    const at = Array.from({ length: 37 }, (_, i) => feedAdAt(i, 12));
    expect(at[2]).toBe("video");
    expect(at.flatMap((k, i) => (k === "native" ? [i] : []))).toEqual([12, 24, 36]);
    expect(at.filter(Boolean)).toHaveLength(4);
    // Fewer than three videos: the sponsored video follows the last one, once.
    expect([0, 1, 2, 3].map(feedAdAtEnd)).toEqual([false, true, true, false]);
  });

  it("Shorts: one ad after every 8 Shorts", () => {
    expect([1, 7, 8].map((n) => nextShortsSlot(n, 8))).toEqual([8, 8, 8]);
    expect([9, 16, 17].map((n) => nextShortsSlot(n, 8))).toEqual([16, 16, 24]);
  });

  it("Shorts: the next ad is asked for up to 3 Shorts before its place, at the Studio number", () => {
    // Every 3: asked on the 1st Short for place 3, and on the 3rd Short for place 6.
    expect([1, 2, 3, 4, 6].map((n) => shortsSlotToAsk(n, 3))).toEqual([3, 3, 6, 6, 9]);
    // Every 9 or 20: nothing is asked until 3 Shorts before the place.
    expect([1, 5, 6, 8, 9].map((n) => shortsSlotToAsk(n, 9))).toEqual([0, 0, 9, 9, 0]);
    expect([16, 17, 19, 20, 37].map((n) => shortsSlotToAsk(n, 20))).toEqual([0, 20, 20, 0, 40]);
    // Places are always multiples of the Studio number, and never the Short already being watched.
    for (const every of [3, 9, 20, 50])
      for (let n = 1; n <= 120; n++) {
        const slot = shortsSlotToAsk(n, every);
        if (slot) expect(slot % every === 0 && slot > n && slot - n <= 3).toBe(true);
      }
  });

  it("only the holder of the owner key, or the confirmed owner account, counts as the owner", async () => {
    localStorage.clear();
    const hash = await sha256Hex("0123456789abcdef0123456789abcdef");
    expect(await isOwnerBrowser(hash)).toBe(false);
    localStorage.setItem("lg:owner-key", "ffffffffffffffffffffffffffffffff");
    expect(await isOwnerBrowser(hash)).toBe(false);
    localStorage.setItem("lg:owner-key", "0123456789abcdef0123456789abcdef");
    expect(await isOwnerBrowser(hash)).toBe(true);
    localStorage.clear();
    markOwner(true);
    expect(await isOwnerBrowser("")).toBe(true);
    markOwner(false);
    expect(await isOwnerBrowser("")).toBe(false);
  });

  it("the visitor file carries the key's fingerprint, never the key", () => {
    const file = publicAdFile(AdSettings.parse({ on: true }), "abc");
    expect(Object.keys(file).sort()).toEqual([...Object.keys(ADS_OFF), "ownerHash"].sort());
  });
});

describe("video ads", () => {
  const vast = (inner: string) => `<?xml version="1.0"?><VAST version="3.0">${inner}</VAST>`;
  const inline = vast(`<Ad id="1"><InLine><Impression><![CDATA[https://s.magsrv.com/imp]]></Impression><Creatives><Creative><Linear skipoffset="00:00:05"><TrackingEvents><Tracking event="start"><![CDATA[https://s.magsrv.com/start]]></Tracking><Tracking event="complete"><![CDATA[javascript:alert(1)]]></Tracking></TrackingEvents><VideoClicks><ClickThrough><![CDATA[https://adv.example/go]]></ClickThrough><ClickTracking><![CDATA[https://s.magsrv.com/click]]></ClickTracking></VideoClicks><MediaFiles><MediaFile type="video/webm" width="640"><![CDATA[https://cdn.example/a.webm]]></MediaFile><MediaFile type="video/mp4" width="1920"><![CDATA[https://cdn.example/big.mp4]]></MediaFile><MediaFile type="video/mp4" width="720"><![CDATA[https://cdn.example/a.mp4]]></MediaFile></MediaFiles></Linear></Creative></Creatives></InLine></Ad>`);

  it("reads the video, the click address and the tracking, and drops unsafe addresses", () => {
    const { ad } = parseVast(inline);
    expect(ad).toMatchObject({
      src: "https://cdn.example/a.mp4",
      click: "https://adv.example/go",
      impressions: ["https://s.magsrv.com/imp"],
      clicks: ["https://s.magsrv.com/click"],
      skipAfter: 5,
    });
    expect(ad?.events).toEqual({ start: ["https://s.magsrv.com/start"] });
  });

  it("no ad from the network means nothing to show", () => {
    expect(parseVast(vast("")).ad).toBeNull();
    expect(parseVast("not xml <").ad).toBeNull();
  });

  it("keeps a wrapper's tracking when it points at another ad", () => {
    const outer = parseVast(
      vast(`<Ad><Wrapper><VASTAdTagURI><![CDATA[https://s.magsrv.com/next]]></VASTAdTagURI><Impression><![CDATA[https://w.example/imp]]></Impression></Wrapper></Ad>`),
    );
    expect(outer.wrapper).toBe("https://s.magsrv.com/next");
    const merged = mergeAds(outer.ad!, parseVast(inline).ad!);
    expect(merged.impressions).toEqual(["https://w.example/imp", "https://s.magsrv.com/imp"]);
    expect(merged.src).toBe("https://cdn.example/a.mp4");
  });
});

describe("where ad code may live", () => {
  const AD_CODE = /Sponsored["']|hooks\/useAds|lib\/video-ad|magsrv/;
  it("Studio, Admin, Sign-in and the watch page load no ad code", () => {
    for (const file of [
      "src/routes/studio.tsx",
      "src/routes/admin.tsx",
      "src/routes/login.tsx",
      "src/routes/settings.tsx",
      "src/routes/post.$id.tsx",
      "src/routes/search.tsx",
      "src/routes/tag.$tag.tsx",
      "src/components/AdminPanel.tsx",
      "src/components/Shell.tsx",
      "src/routes/__root.tsx",
    ])
      expect(AD_CODE.test(readFileSync(file, "utf8")), file).toBe(false);
  });
  it("only Home, Shorts and Explore ask for ads", () => {
    const users = ["src/components/VideoFeed.tsx", "src/components/ShortsFeed.tsx", "src/routes/explore.tsx"];
    for (const file of users) expect(readFileSync(file, "utf8")).toMatch(/useAds\("(home|shorts|explore)"\)/);
  });
  it("the ad file is the one the visitor pages read", () => {
    expect(ADS_FILE).toBe("site/ads.json");
    expect(readFileSync("src/lib/api.ts", "utf8")).toContain(`getJson("${ADS_FILE}")`);
  });
  it("the visitor site lets the ad network load, and nothing wider for scripts", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self' 'unsafe-inline' https://*.magsrv.com;");
    expect(CONTENT_SECURITY_POLICY).toMatch(/connect-src 'self' https:\/\/\*\.magsrv\.com /);
    expect(linkOrigin(SHORTS_BACKUP_URL)).toBe("https://windy-imagination.com");
    expect(CONTENT_SECURITY_POLICY).toContain(" https://windy-imagination.com ");
  });
});

describe("Shorts and Home: ExoClick first, the backup network only when ExoClick has no ad", () => {
  const BACKUP = "https://backup.example/vast";
  const vastWith = (file: string) =>
    `<VAST version="3.0"><Ad><InLine><Creatives><Creative><Linear><MediaFiles><MediaFile type="video/mp4" width="720"><![CDATA[${file}]]></MediaFile></MediaFiles></Linear></Creative></Creatives></InLine></Ad></VAST>`;
  const EMPTY = `<VAST version="3.0"></VAST>`;
  /** Stands in for the two networks; returns the addresses that were asked, in order. */
  function networks(exo: string | "down", backup: string) {
    const asked: { url: string; credentials: unknown }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      asked.push({ url, credentials: init?.credentials });
      if (url.includes("magsrv.com")) {
        if (exo === "down") throw new Error("blocked");
        return new Response(exo);
      }
      return new Response(backup);
    });
    return asked;
  }
  afterEach(() => vi.unstubAllGlobals());

  it("ExoClick has an ad: it is shown and the backup network is never asked", async () => {
    const asked = networks(vastWith("https://exo.example/a.mp4"), vastWith("https://hill.example/b.mp4"));
    expect((await loadVideoAd("6147432", BACKUP))?.src).toBe("https://exo.example/a.mp4");
    expect(asked.map((a) => a.url)).toEqual(["https://s.magsrv.com/v1/vast.php?idz=6147432"]);
  });

  it("ExoClick returns no ad: the backup network's one ad is shown", async () => {
    const asked = networks(EMPTY, vastWith("https://hill.example/b.mp4"));
    expect((await loadVideoAd("6147432", BACKUP))?.src).toBe("https://hill.example/b.mp4");
    expect(asked.map((a) => a.url)).toEqual(["https://s.magsrv.com/v1/vast.php?idz=6147432", BACKUP]);
    expect(asked[1]?.credentials).toBe("omit");
  });

  it("ExoClick cannot be reached: the backup network is asked", async () => {
    networks("down", vastWith("https://hill.example/b.mp4"));
    expect((await loadVideoAd("6147432", BACKUP))?.src).toBe("https://hill.example/b.mp4");
  });

  it("both have no ad: nothing is shown", async () => {
    networks(EMPTY, EMPTY);
    expect(await loadVideoAd("6147432", BACKUP)).toBeNull();
  });

  it("without a backup link only ExoClick is asked", async () => {
    const asked = networks(EMPTY, vastWith("https://hill.example/b.mp4"));
    expect(await loadVideoAd("6147432")).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it("Home: its own ExoClick zone first, the same backup link when ExoClick has no ad", async () => {
    const home = adsFor("home", ALL_ON, false);
    expect(home?.video).toBe("6147436");
    expect(home?.backup).toBe(SHORTS_BACKUP_URL);
    const asked = networks(EMPTY, vastWith("https://hill.example/b.mp4"));
    expect((await loadVideoAd(home!.video, home!.backup))?.src).toBe("https://hill.example/b.mp4");
    expect(asked.map((a) => a.url)).toEqual(["https://s.magsrv.com/v1/vast.php?idz=6147436", SHORTS_BACKUP_URL]);
    // Every Home video card hands the backup link on; none asks ExoClick alone.
    const feed = readFileSync("src/components/VideoFeed.tsx", "utf8");
    expect(feed.match(/<SponsoredVideo /g)).toHaveLength(4);
    expect(feed.match(/<SponsoredVideo zone=\{ads\.video\} backup=\{ads\.backup\}/g)).toHaveLength(4);
  });

  it("Explore has no backup, and an unusable saved link counts as none", () => {
    expect(adsFor("explore", ALL_ON, false)?.backup).toBe("");
    expect(adsFor("home", { ...ALL_ON, shortsBackup: "" }, false)?.backup).toBe("");
    expect(AdSettings.parse({ shortsBackup: "javascript:alert(1)" }).shortsBackup).toBe("");
    expect(AdSettings.parse({ shortsBackup: "" }).shortsBackup).toBe("");
  });
});
