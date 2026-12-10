export type PlateReply = { has: boolean; preview?: string; error?: string };
export type PanelMessage = { kind: "warn" | "error" | "success"; text: string };
export type PanelState = {
  phase: "idle" | "counting" | "capturing";
  remaining: number;
  hasPlate: boolean;
  preview?: string;
  // The background picture (a data URL): it also stands in for the empty-room photo.
  picture?: string;
  usePicture: boolean;
  message: PanelMessage | null;
};
export type PanelEvent =
  | { type: "status"; reply: PlateReply | null }
  | { type: "start" }
  | { type: "tick" }
  | { type: "captured"; reply: PlateReply | null }
  | { type: "picture"; dataUrl: string | null; chosen: boolean }
  | { type: "pictureError"; text: string }
  | { type: "usePicture"; on: boolean };

export const initialPanel: PanelState = { phase: "idle", remaining: 0, hasPlate: false, usePicture: true, message: null };

export function shownPhoto(state: PanelState): string | undefined {
  return undefined;
}

const COUNTDOWN = 3;
const NO_ENGINE: PanelMessage = { kind: "error", text: "Open a Meet, Discord or Teams call with the camera on." };
const NO_PLATE: PanelMessage = { kind: "warn", text: "No empty-room photo yet: crow vanish needs one." };

// Toolbar popup: a 3 s countdown lets the user step out of frame, then the engine captures the plate.
export function panelReducer(state: PanelState, event: PanelEvent): PanelState {
  switch (event.type) {
    case "status": {
      const { reply } = event;
      if (!reply) return { ...state, message: NO_ENGINE };
      if (reply.error) return { ...state, message: { kind: "error", text: reply.error } };
      return { ...state, hasPlate: reply.has, preview: reply.preview, message: reply.has || state.picture ? null : NO_PLATE };
    }
    case "start":
      return state.phase === "idle" ? { ...state, phase: "counting", remaining: COUNTDOWN, message: null } : state;
    case "tick":
      if (state.phase !== "counting") return state;
      return state.remaining > 1 ? { ...state, remaining: state.remaining - 1 } : { ...state, phase: "capturing", remaining: 0 };
    case "captured": {
      const { reply } = event;
      const idle = { ...state, phase: "idle" as const, remaining: 0 };
      if (!reply) return { ...idle, message: NO_ENGINE };
      if (reply.error) return { ...idle, message: { kind: "error", text: reply.error } };
      return { ...idle, hasPlate: true, preview: reply.preview, message: { kind: "success", text: "Photo saved." } };
    }
    case "picture": {
      // The popup's first look at storage found none: nothing changed.
      if (!event.dataUrl && !event.chosen) return state;
      const { picture: _, ...rest } = state;
      const next: PanelState = event.dataUrl ? { ...rest, picture: event.dataUrl } : rest;
      if (!event.chosen) return { ...next, message: state.message === NO_PLATE ? null : state.message };
      return { ...next, message: !event.dataUrl && !state.hasPlate ? NO_PLATE : { kind: "success", text: event.dataUrl ? "Picture saved." : "Picture removed." } };
    }
    case "pictureError":
      return { ...state, message: { kind: "error", text: event.text } };
    case "usePicture":
      return state;
  }
}
