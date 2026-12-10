export type PlateReply = { has: boolean; preview?: string; error?: string };
export type PanelMessage = { kind: "warn" | "error" | "success"; text: string };
export type PanelState = {
  phase: "idle" | "counting" | "capturing";
  remaining: number;
  hasPlate: boolean;
  preview?: string;
  // The background picture (a data URL): it also stands in for the empty-room photo.
  picture?: string;
  message: PanelMessage | null;
};
export type PanelEvent =
  | { type: "status"; reply: PlateReply | null }
  | { type: "start" }
  | { type: "tick" }
  | { type: "captured"; reply: PlateReply | null }
  | { type: "picture"; dataUrl: string | null; chosen: boolean }
  | { type: "pictureError"; text: string };

export const initialPanel: PanelState = { phase: "idle", remaining: 0, hasPlate: false, message: null };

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
      return { ...state, hasPlate: reply.has, preview: reply.preview, message: reply.has ? null : NO_PLATE };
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
    case "picture":
    case "pictureError":
      return state;
  }
}
