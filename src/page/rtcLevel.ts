// Records Meet's peer connections (behaviour unchanged) so the page can read the level of the audio
// Meet actually sends, after its own processing.
const peers = new Set<RTCPeerConnection>();

export function watchPeerConnections() {
  const Original = window.RTCPeerConnection;
  if (!Original) return;
  // A Proxy keeps the native name, toString, statics and instanceof.
  window.RTCPeerConnection = new Proxy(Original, {
    construct(target, args, newTarget) {
      const pc = Reflect.construct(target, args, newTarget) as RTCPeerConnection;
      peers.add(pc);
      return pc;
    },
  });
}

export type EnergySnapshot = Map<RTCPeerConnection, { energy: number; duration: number }>;

// Cumulative energy of each connection's outbound audio source.
export async function sentEnergy(): Promise<EnergySnapshot> {
  const snap: EnergySnapshot = new Map();
  for (const pc of peers) {
    // close() does not fire connectionstatechange, so closed connections are pruned here.
    if (pc.connectionState === "closed" || pc.signalingState === "closed") {
      peers.delete(pc);
      continue;
    }
    const stats = await pc.getStats().catch(() => null);
    stats?.forEach((s: { type: string; kind?: string; totalAudioEnergy?: number; totalSamplesDuration?: number }) => {
      if (s.type === "media-source" && s.kind === "audio" && typeof s.totalAudioEnergy === "number" && typeof s.totalSamplesDuration === "number") {
        snap.set(pc, { energy: s.totalAudioEnergy, duration: s.totalSamplesDuration });
      }
    });
  }
  return snap;
}

// RMS level sent between two snapshots, 0 to 1, from the loudest connection; null when nothing was sent.
export function sentLevel(before: EnergySnapshot, after: EnergySnapshot): number | null {
  let level: number | null = null;
  for (const [pc, end] of after) {
    const start = before.get(pc);
    if (!start || end.duration <= start.duration) continue;
    level = Math.max(level ?? 0, Math.sqrt((end.energy - start.energy) / (end.duration - start.duration)));
  }
  return level;
}
