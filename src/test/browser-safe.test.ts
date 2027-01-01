import { afterEach, describe, expect, it, vi } from "vitest";
import { canWatchScroll } from "@/lib/browser-safe";

afterEach(() => vi.unstubAllGlobals());

describe("scroll watching on older browsers", () => {
  it("is off when the browser names the feature but leaves it empty", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    expect(canWatchScroll()).toBe(false);
    vi.stubGlobal("IntersectionObserver", null);
    expect(canWatchScroll()).toBe(false);
  });

  it("is on when the browser really has it", () => {
    vi.stubGlobal("IntersectionObserver", class {});
    expect(canWatchScroll()).toBe(true);
  });
});
