"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveSale } from "@/lib/whatnot-analytics/live-store";
import { saleFrame, whatnotShowId } from "@/lib/whatnot-analytics/photo-times";

type Frame = { at: number; pixels: Blob };
type Session = { stream: MediaStream; show: string; frames: Frame[]; armed: boolean };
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
      active.current = { stream, show, frames: [], armed: false };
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
        session.frames = session.frames.filter(f => f.at >= at - 30000);
        session.frames.push({ pixels, at });
      }, "image/jpeg", 0.76);
    }
    handle = player.requestVideoFrameCallback(sample);
    return () => player.cancelVideoFrameCallback(handle);
  }, [phase]);
  function confirm() {
    if (!active.current || !video.current?.videoWidth) return;
    active.current.armed = true;
    setMessage("Listening for sales from the selected show.");
    setPhase("on");
  }
  const onOrders = useCallback((orders: LiveSale[], serverTime: number | undefined, elapsed: number) => {
    const session = active.current;
    if (!session?.armed) return;
    const offset = serverTime === undefined ? 0 : serverTime - (clock() - elapsed / 2);
    for (const order of orders) {
      if (order.showId.toLowerCase() !== session.show || !order.soldAt || order.hasPhoto || /refund|cancel/i.test(order.status)) continue;
      const frame = elapsed > 1800 ? undefined : saleFrame(session.frames, Date.parse(order.soldAt) - offset);
      if (!frame) { setMessage("Order " + order.id + " received. No frame close enough to the sale time."); continue; }
      void upload(order, frame, Math.floor(frame.at + offset)).then(saved => {
        if (active.current === session) setMessage("Order " + order.id + (saved ? " · Photo saved." : " · Photo upload failed. Check your connection and staff sign-in."));
      });
    }
  }, []);
  return { url, setUrl, phase, message, setVideo, select, confirm, stop, onOrders };
}
