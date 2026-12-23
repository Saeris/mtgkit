import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ago } from "../ago.ts";

describe("how long ago a draft was kept", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-22T12:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is said in the largest unit that has gone by, so that a draft of last week is not counted out in minutes", () => {
    expect(ago("2026-12-22T11:48:00.000Z")).toBe("12 minutes ago");
    expect(ago("2026-12-22T09:00:00.000Z")).toBe("3 hours ago");
    expect(ago("2026-12-21T11:00:00.000Z")).toBe("yesterday");
    expect(ago("2026-12-15T12:00:00.000Z")).toBe("7 days ago");
  });

  it("is a moment ago within the minute, where the format's own word is of a minute still going on", () => {
    expect(ago("2026-12-22T11:59:40.000Z")).toBe("a moment ago");
    // A clock a little ahead of this one kept it: still a moment ago, and never in the future.
    expect(ago("2026-12-22T12:00:20.000Z")).toBe("a moment ago");
  });
});
