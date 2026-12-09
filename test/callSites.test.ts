import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isCallSite, siteMatches } from "../src/core/callSites";

const manifest = JSON.parse(readFileSync(new URL("../src/manifest.json", import.meta.url), "utf8"));

describe("isCallSite", () => {
  it.each(["https://meet.google.com", "https://discord.com"])("accepts %s", (origin) => {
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
    "https://teams.microsoft.com",
  ])("rejects %j", (origin) => {
    expect(isCallSite(origin)).toBe(false);
  });
});

describe("siteMatches", () => {
  it("lists one whole-site pattern per call site", () => {
    expect(siteMatches()).toEqual(["https://meet.google.com/*", "https://discord.com/*"]);
  });

  it("is what the manifest injects into and exposes the engine to", () => {
    const lists = [
      ...manifest.content_scripts.map((c: { matches: string[] }) => c.matches),
      ...manifest.web_accessible_resources.map((w: { matches: string[] }) => w.matches),
    ];
    expect(lists).toHaveLength(3);
    for (const matches of lists) expect(matches).toEqual(siteMatches());
  });
});
