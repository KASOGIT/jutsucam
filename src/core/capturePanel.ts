export type PlateReply = { has: boolean; preview?: string; error?: string };
export type PanelMessage = { kind: "warn" | "error" | "success"; text: string };
export type PanelState = {
  phase: "idle" | "counting" | "capturing";
  remaining: number;
  hasPlate: boolean;
  preview?: string;
  message: PanelMessage | null;
};
export type PanelEvent =
  | { type: "status"; reply: PlateReply | null }
  | { type: "start" }
  | { type: "tick" }
  | { type: "captured"; reply: PlateReply | null };

export const initialPanel: PanelState = { phase: "idle", remaining: 0, hasPlate: false, message: null };

export function panelReducer(state: PanelState, _event: PanelEvent): PanelState {
  return state;
}
