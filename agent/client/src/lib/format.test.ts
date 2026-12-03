import { describe, expect, it } from "vitest";
import { describeDevice, firstName, formatRelative, initials } from "./format";

describe("initials", () => {
  it("uses the first and last name", () => {
    expect(initials("Ada Okafor")).toBe("AO");
  });

  it("uses a single letter for a single name", () => {
    expect(initials("Prince")).toBe("P");
  });

  it("ignores extra whitespace and empty names", () => {
    expect(initials("  Ada   Lovelace  Okafor ")).toBe("AO");
    expect(initials("   ")).toBe("?");
  });
});

describe("firstName", () => {
  it("returns the first token", () => {
    expect(firstName("Ada Okafor")).toBe("Ada");
  });
});

describe("formatRelative", () => {
  const now = Date.parse("2026-01-01T12:00:00.000Z");

  it("describes past events", () => {
    expect(formatRelative("2026-01-01T10:00:00.000Z", now)).toBe("2 hours ago");
    expect(formatRelative("2025-12-30T12:00:00.000Z", now)).toBe("2 days ago");
  });

  it("falls back to just now for sub-minute differences", () => {
    expect(formatRelative("2026-01-01T11:59:45.000Z", now)).toBe("just now");
  });
});

describe("describeDevice", () => {
  it("summarises a Chrome user agent", () => {
    expect(
      describeDevice(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      ),
    ).toBe("Chrome on Linux");
  });

  it("recognises iOS Safari", () => {
    expect(
      describeDevice(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iOS");
  });

  it("handles a missing user agent", () => {
    expect(describeDevice(null)).toBe("Unknown device");
  });
});
