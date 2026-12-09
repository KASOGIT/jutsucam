// Records Meet's peer connections (behaviour unchanged) so the page can read the level of the audio
// Meet actually sends, after its own processing.
const peers = new Set<RTCPeerConnection>();

export function watchPeerConnections() {
  const Original = window.RTCPeerConnection;
  if (!Original) return;
  class Watched extends Original {
    constructor(...args: ConstructorParameters<typeof RTCPeerConnection>) {
      super(...args);
      peers.add(this);
      this.addEventListener("connectionstatechange", () => {
        if (this.connectionState === "closed") peers.delete(this);
      });
    }
  }
  window.RTCPeerConnection = Watched;
}

// The loudest outbound audio source across the connections, 0 to 1; null when nothing is sent.
export async function sentAudioLevel(): Promise<number | null> {
  let level: number | null = null;
  for (const pc of peers) {
    const stats = await pc.getStats().catch(() => null);
    stats?.forEach((s: { type: string; kind?: string; audioLevel?: number }) => {
      if (s.type === "media-source" && s.kind === "audio" && typeof s.audioLevel === "number") level = Math.max(level ?? 0, s.audioLevel);
    });
  }
  return level;
}
