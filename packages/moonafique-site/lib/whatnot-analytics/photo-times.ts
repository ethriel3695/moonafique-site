/** Choose the last frame visible at the signed order time. A gap means no photo. */
export const maxFrameAge = 1000;
export function saleFrame<T extends { at: number }>(frames: T[], saleAt: number) {
  return frames.findLast(frame => frame.at <= saleAt && saleAt - frame.at <= maxFrameAge);
}

export function whatnotShowId(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !["whatnot.com", "www.whatnot.com"].includes(url.hostname)) return null;
    return url.pathname.match(/\/(?:live|shows?)\/([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})(?:\/|$)/i)?.[1].toLowerCase() ?? null;
  } catch { return null; }
}
