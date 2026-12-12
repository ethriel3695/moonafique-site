"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { LiveFeed, LiveSale } from "@/lib/whatnot-analytics/live-store";

import { useSalePhotos } from "./use-sale-photos";

const sample: LiveSale = { id: "preview", showId: "", hasPhoto: false, seq: 0, soldAt: null, buyer: "samplebuyer", status: "sample",
  items: "1 × Violet fox art card", subtotal: "12", currency: "USD" };
function amount(sale: LiveSale) {
  return sale.subtotal && sale.currency ? new Intl.NumberFormat("en-US", { style: "currency", currency: sale.currency }).format(Number(sale.subtotal)) : "Amount pending";
}
export function LiveSales({ initial, configured, poll }: {
  initial: LiveFeed; configured: boolean; poll: (cursor: number) => Promise<LiveFeed>;
}) {
  const { url, setUrl, phase, receivingFrames, message, setVideo, select, confirm, stop, onOrders } = useSalePhotos();
  const [recent, setRecent] = useState(initial.recent);
  const [queue, setQueue] = useState<LiveSale[]>([]);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let stopped = false;
    let cursor = initial.cursor;
    let timer: ReturnType<typeof setTimeout>;
    async function update() {
      let delay = 2500;
      try {
        const start = performance.now();
        const result = await poll(cursor);
        if (stopped) return;
        cursor = result.cursor;
        delay = result.added.length === 50 ? 100 : 2500;
        setRecent(result.recent);
        onOrders(result, performance.now() - start);
        const fresh = result.added.filter(sale => sale.soldAt && Date.now() - Date.parse(sale.soldAt) < 5 * 60_000 && !/cancel|refund/i.test(sale.status));
        if (fresh.length) setQueue(current => [...current, ...fresh]);
        setOffline(false);
      } catch {
        if (!stopped) setOffline(true);
        delay = 6000;
      }
      if (!stopped) timer = setTimeout(update, delay);
    }
    timer = setTimeout(update, 1500);
    return () => { stopped = true; clearTimeout(timer); };
  }, [initial.cursor, poll, onOrders]);
  const active = queue[0];
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setQueue(current => current.slice(1)), 7000);
    return () => clearTimeout(timer);
  }, [active]);
  const popup = active && (recent.find(row => row.id === active.id) ?? active);
  return <section className="max-w-4xl space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div>
      <h1 className="text-4xl">Live sales</h1><p className="mt-2 text-muted-foreground">Keep this page open while you sell on Whatnot.</p>
    </div><Button variant="outline" onClick={() => setQueue(current => [...current.filter(sale => sale.id !== sample.id), sample])}>Preview popup</Button></div>
    <p role="status" className="rounded-lg border bg-white px-4 py-3 text-sm">{offline ? "Connection interrupted. Reconnecting…" :
      !configured ? "Setup needed. Add the Whatnot signing secret to Vercel Production and redeploy." :
      recent.length ? "Listening for new sale notifications." : "Listening. Waiting for the first signed show order."}</p>
    <section aria-label="Sale photos" className="space-y-3 rounded-xl border bg-white p-5">
      <h2 className="text-2xl">Sale photos</h2>
      <p className="text-sm">Open the Whatnot audience view in its own tab. Keep this dashboard visible in a separate window while selling. Photos include everything visible in the shared tab.</p>
      <label className="grid gap-1 text-sm font-semibold">Whatnot show link
        <input type="url" disabled={phase !== "off"} value={url} onChange={e => setUrl(e.target.value)}
          className="w-full rounded-lg border p-2 font-normal" placeholder="https://www.whatnot.com/live/…" /></label>
      <video ref={setVideo} autoPlay playsInline muted aria-label="Selected show tab"
        className={phase === "preview" || phase === "on" ? "max-h-56 max-w-full rounded border" : "hidden"} />
      {phase === "off" ? <Button type="button" variant="outline" onClick={select} disabled={!configured}>Choose show tab</Button> :
        <div className="flex flex-wrap items-center gap-3">
          {phase === "preview" && <Button onClick={confirm}>This is my show · start photos</Button>}
          {phase === "on" && <strong role="status">{receivingFrames ? "Sale photos on" :
            "Waiting for video frames. Keep Live Sales visible and the shared show playing."}</strong>}
          <Button variant="outline" onClick={stop}>Stop sharing</Button></div>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
    <h2 className="text-2xl">Recent show orders</h2>
    {recent.length === 0 ? <p>No show orders received yet.</p> : <ul className="divide-y rounded-xl border bg-white px-4">
      {recent.map(sale => <li key={sale.id} className="flex flex-wrap justify-between gap-2 py-3"><div>
        <strong>{sale.buyer ? "@"+sale.buyer : "Buyer unavailable"}</strong><p>{sale.items || "Looking up items…"}</p>
        <small>Order {sale.id} · {sale.status.replaceAll("_"," ")}</small>
        {sale.hasPhoto && <a className="ml-2 text-sm underline" href={"/admin/whatnot/photos/"+sale.id} target="_blank" rel="noreferrer">View sale photo</a>}</div><strong>{amount(sale)}</strong></li>)}</ul>}
    {popup && <aside aria-label="Sale popup" className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-2xl border bg-white p-5 shadow-xl">
      <div role="status"><strong className="text-primary">{popup.id === sample.id ? "Sample sale" : "New Whatnot sale"}</strong>
        <h2 className="my-2 text-2xl">{popup.buyer ? "@"+popup.buyer : "Buyer unavailable"} · {amount(popup)}</h2>
        <p>{popup.items || "Looking up items…"}</p><p className="mt-1 text-sm">{popup.id === sample.id ? "Preview only" : "Order "+popup.id+" · "+popup.status.replaceAll("_"," ")}</p></div>
      <Button size="sm" variant="outline" className="mt-3" onClick={() => setQueue(current => current.slice(1))}>Dismiss</Button>
    </aside>}
  </section>;
}
