// The sites JutsuCam runs on. The manifest's three `matches` lists must equal siteMatches() (tested).
export type CallSite = { name: string; origin: string };

export const CALL_SITES: readonly CallSite[] = [
  { name: "Google Meet", origin: "https://meet.google.com" },
  { name: "Discord", origin: "https://discord.com" },
  // Work and school accounts on both Microsoft domains, personal accounts on teams.live.com.
  { name: "Microsoft Teams", origin: "https://teams.microsoft.com" },
  { name: "Microsoft Teams", origin: "https://teams.cloud.microsoft" },
  { name: "Microsoft Teams", origin: "https://teams.live.com" },
];

export const isCallSite = (origin: string): boolean => CALL_SITES.some((site) => site.origin === origin);

export const siteMatches = (): string[] => CALL_SITES.map((site) => `${site.origin}/*`);
