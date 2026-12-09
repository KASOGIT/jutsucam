import { describe, expect, it } from "vitest";
import manifest from "../src/manifest.json";
import { isCallSite, siteMatches } from "../src/core/callSites";

describe("isCallSite", () => {
  it.each([
    "https://meet.google.com",
    "https://discord.com",
    "https://teams.microsoft.com",
    "https://teams.cloud.microsoft",
    "https://teams.live.com",
  ])("accepts %s", (origin) => {
    expect(isCallSite(origin)).toBe(true);
  });

  it.each([
    "https://discord.com.evil.com",
    "http://discord.com",
    "https://ptb.discord.com",
    "https://canary.discord.com",
    "https://discord.com/",
    "http://meet.google.com",
    "null",
    "",
    "https://teams.microsoft.com.evil.com",
    "http://teams.microsoft.com",
    "https://teams.microsoft.com/",
    "https://microsoft.com",
    "https://cloud.microsoft",
    "https://live.com",
  ])("rejects %j", (origin) => {
    expect(isCallSite(origin)).toBe(false);
  });
});

describe("siteMatches", () => {
  it("lists one whole-site pattern per call site", () => {
    expect(siteMatches()).toEqual([
      "https://meet.google.com/*",
      "https://discord.com/*",
      "https://teams.microsoft.com/*",
      "https://teams.cloud.microsoft/*",
      "https://teams.live.com/*",
    ]);
  });

  it("is what the manifest injects into and exposes the engine to", () => {
    const lists = [
      ...manifest.content_scripts.map((c) => c.matches),
      ...manifest.web_accessible_resources.map((w) => w.matches),
    ];
    expect(lists).toHaveLength(3);
    for (const matches of lists) expect(matches).toEqual(siteMatches());
  });
});
