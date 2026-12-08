"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveFeed, LiveSale } from "@/lib/whatnot-analytics/live-store";
import { maxFrameAge, saleFrame, whatnotShowId } from "@/lib/whatnot-analytics/photo-times";

type Frame = { at: number; pixels: Blob };
type Session = {
  stream: MediaStream;
  show: string;
  frames: Frame[];
  armed: boolean;
  clock?: { offset: number; measuredAt: number };
  pending: Map<string, { order: LiveSale; saleAt: number; receivedAt: number }>;
};
const bufferDuration = 30_000;
const clock = () => performance.timeOrigin + performance.now();

async function upload(order: LiveSale, frame: Frame, serverFrameTime: number) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch("/admin/whatnot/photos/" + encodeURIComponent(order.id), {
        method: "POST", redirect: "error", body: frame.pixels, signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "image/jpeg", "X-Whatnot-Show": order.showId, "X-Frame-Time": new Date(serverFrameTime).toISOString() },
      });
      if (response.status === 204) return true;
      if (response.status < 500 && response.status !== 429) return false;
    } catch { /* Retry the same frame and order after a dropped connection. */ }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
  }
  return false;
}

export function useSalePhotos() {
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<"off" | "selecting" | "preview" | "on">("off");
  const [receivingFrames, setReceivingFrames] = useState(false);
  const [message, setMessage] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const setVideo = useCallback((element: HTMLVideoElement | null) => { video.current = element; }, []);
  const active = useRef<Session | null>(null);
  const generation = useRef(0);
  const teardown = useCallback(() => {
    generation.current++;
    const session = active.current;
    active.current = null;
    if (session) {
      session.frames.length = 0;
      for (const track of session.stream.getTracks()) track.stop();
    }
    if (video.current) video.current.srcObject = null;
  }, []);
  useEffect(() => teardown, [teardown]);
  const stop = useCallback(() => {
    teardown();
    setPhase("off");
    setMessage("Tab sharing stopped.");
  }, [teardown]);

  async function select() {
    const show = whatnotShowId(url);
    if (!show) { setMessage("Paste a Whatnot live show link that includes the show ID."); return; }
    if (!navigator.mediaDevices?.getDisplayMedia || !video.current?.requestVideoFrameCallback) { setMessage("Open this page in desktop Chrome to share a show tab."); return; }
    const token = ++generation.current;
    setPhase("selecting");
    setMessage("");
    try {
      const options = { audio: false, video: { displaySurface: "browser" }, selfBrowserSurface: "exclude",
        monitorTypeSurfaces: "exclude", surfaceSwitching: "exclude" };
      const stream = await navigator.mediaDevices.getDisplayMedia(options);
      const track = stream.getVideoTracks()[0];
      if (generation.current !== token || track?.getSettings().displaySurface !== "browser") {
        stream.getTracks().forEach(t => t.stop());
        if (generation.current === token) { setPhase("off"); setMessage("Choose a browser tab in the sharing dialog."); }
        return;
      }
      active.current = { stream, show, frames: [], armed: false, pending: new Map() };
      track.addEventListener("ended", () => { if (generation.current === token) stop(); }, { once: true });
      if (!video.current) throw Error("Missing preview");
      video.current.srcObject = stream;
      await video.current.play();
      if (generation.current === token) setPhase("preview");
    } catch {
      if (generation.current !== token) return;
      teardown();
      setPhase("off");
      setMessage("Tab sharing could not start. Check Chrome’s screen-sharing permission and choose the Whatnot tab again.");
    }
  }
  useEffect(() => {
    const session = active.current, player = video.current;
    if (phase !== "on" || !session || !player) return;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    let handle = 0, previous = -Infinity, busy = false;
    const sample = (now: number, frame: VideoFrameCallbackMetadata) => {
      if (active.current !== session || !session.armed) return;
      handle = player.requestVideoFrameCallback(sample);
      if (!context || busy || now - previous < 200 || !player.videoWidth) return;
      previous = now;
      const scale = Math.min(1, 1024 / Math.max(player.videoWidth, player.videoHeight));
      canvas.width = Math.max(1, Math.round(player.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(player.videoHeight * scale));
      context.drawImage(player, 0, 0, canvas.width, canvas.height);
      const at = Math.floor(performance.timeOrigin + frame.presentationTime);
      busy = true;
      canvas.toBlob(pixels => {
        busy = false;
        if (!pixels || pixels.size > 512 * 1024 || active.current !== session || !session.armed) return;
        session.frames = session.frames.filter(f => f.at >= at - bufferDuration);
        session.frames.push({ pixels, at });
      }, "image/jpeg", 0.76);
    }
    handle = player.requestVideoFrameCallback(sample);
    const checkFrames = setInterval(() => {
      const lastFrame = session.frames.at(-1);
      setReceivingFrames(!!lastFrame && clock() - lastFrame.at <= maxFrameAge);
    }, 500);
    return () => { player.cancelVideoFrameCallback(handle); clearInterval(checkFrames); };
  }, [phase]);
  function confirm() {
    if (!active.current || !video.current?.videoWidth) return;
    active.current.armed = true;
    setReceivingFrames(false);
    setMessage("Listening for sales from the selected show.");
    setPhase("on");
  }
  const onOrders = useCallback((feed: LiveFeed, elapsed: number) => {
    const session = active.current;
    if (!session?.armed) return;
    const { serverStartedAt, serverTime } = feed;
    const serverWork = serverTime === undefined || serverStartedAt === undefined ? 0 : serverTime - serverStartedAt;
    // Only the transit time contributes uncertainty when comparing the two clocks.
    const transit = Math.max(0, elapsed - serverWork);
    const now = clock();
    if (serverTime !== undefined && transit <= 1800) {
      session.clock = { offset: serverTime - (now - transit / 2), measuredAt: now };
    }
    for (const order of feed.added) {
      if (!order.soldAt || order.hasPhoto || /refund|cancel/i.test(order.status)) continue;
      if (order.showId.toLowerCase() !== session.show) {
        setMessage("A sale arrived from another show. Check that the shared tab and the pasted show link match.");
        continue;
      }
      session.pending.set(order.id, { order, saleAt: Date.parse(order.soldAt), receivedAt: now });
    }
    for (const [id, { order, saleAt, receivedAt }] of session.pending) {
      if (now - receivedAt > bufferDuration) {
        session.pending.delete(id);
        setMessage("Order " + id + " · Photo missed. The video buffer expired while syncing the sale time.");
        continue;
      }
      if (!session.clock || now - session.clock.measuredAt > bufferDuration) {
        setMessage("Waiting for a faster connection to match the photo to order " + id + ".");
        continue;
      }
      session.pending.delete(id);
      const { offset } = session.clock;
      const frame = saleFrame(session.frames, saleAt - offset);
      if (!frame) { setMessage("Order " + id + " · Photo missed. No video frame was available within one second before the sale."); continue; }
      void upload(order, frame, Math.floor(frame.at + offset)).then(saved => {
        if (active.current === session) setMessage("Order " + order.id + (saved ? " · Photo saved." : " · Photo upload failed. Check your connection and staff sign-in."));
      });
    }
  }, []);
  return { url, setUrl, phase, receivingFrames, message, setVideo, select, confirm, stop, onOrders };
}
