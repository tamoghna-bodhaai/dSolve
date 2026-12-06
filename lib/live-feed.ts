/** Browser-only helpers for sending a phone's camera to the laptop over WebRTC. */

const GATHER_MS = 2_000;

/** Sets our side of the connection and returns it complete, addresses included. */
export async function describe(pc: RTCPeerConnection): Promise<string> {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== "complete") {
    await new Promise<void>((done) => {
      const timer = setTimeout(done, GATHER_MS);
      pc.addEventListener("icegatheringstatechange", () => {
        if (pc.iceGatheringState !== "complete") return;
        clearTimeout(timer);
        done();
      });
    });
  }
  return pc.localDescription?.sdp ?? "";
}

/** The phone's side: answer the laptop's request with the camera's video. */
export async function answerFeed(pc: RTCPeerConnection, offer: string, stream: MediaStream): Promise<string> {
  await pc.setRemoteDescription({ type: "offer", sdp: offer });
  const sender = pc.addTrack(stream.getVideoTracks()[0], stream);
  const sdp = await describe(pc);
  // Only for looking at: the full-size pictures that get checked are sent separately.
  const p = sender.getParameters();
  if (p.encodings?.length) {
    Object.assign(p.encodings[0], { scaleResolutionDownBy: 2, maxFramerate: 30, maxBitrate: 1_500_000 });
    await sender.setParameters(p).catch(() => {});
  }
  return sdp;
}
