// The sites JutsuCam runs on. The manifest's three `matches` lists must equal siteMatches() (tested).
export type CallSite = { name: string; origin: string };

export const CALL_SITES: readonly CallSite[] = [];

export const isCallSite = (_origin: string): boolean => false;

export const siteMatches = (): string[] => [];
