"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { packingDate, type Manifest, type PackingShow } from "@/lib/whatnot-analytics/packing";
import { money } from "@/lib/whatnot-analytics/money";

export function PackingView({ shows, manifest }: { shows: PackingShow[]; manifest: Manifest | null }) {
  const sheet = useRef<HTMLElement>(null);
  const [preparing, setPreparing] = useState(false);
  const [printError, setPrintError] = useState(false);
  async function printManifest() {
    setPreparing(true);
    setPrintError(false);
    try {
      await Promise.all(Array.from(sheet.current?.querySelectorAll("img") ?? [], image => image.decode()));
      window.print();
    } catch { setPrintError(true); }
    finally { setPreparing(false); }
  }
  if (!manifest) return <section><h1 className="text-4xl">Buyer bins</h1><p className="my-5">No imported shows have settled items yet. Refresh the reports in Whatnot business.</p></section>;
  const { show, bins } = manifest;
  return <div>
    <form className="mb-6 flex flex-wrap items-end gap-3" action="/admin/whatnot/packing">
      <label className="grid min-w-0 gap-1 text-sm font-semibold">Past show
        <select key={show.id} name="show" defaultValue={show.id} className="max-w-full rounded-lg border bg-white p-2.5">
          {shows.map(option => <option key={option.id} value={option.id}>{packingDate(option.start)} · {option.title}</option>)}
        </select>
      </label>
      <Button type="submit" variant="outline">Open show</Button>
      <Button type="button" disabled={preparing} onClick={printManifest}>{preparing ? "Preparing photos…" : "Print / save PDF"}</Button>
    </form>
    {printError && <p role="alert">A sale photo could not load. Reload the page before printing.</p>}
    <article ref={sheet} className="packing-sheet">
      <header className="packing-heading">
        <p>Moonafique · Packing manifest</p><h1>{show.title}</h1>
        <p>{packingDate(show.start)} · {bins.length} bins · {manifest.orders} orders · {manifest.units} units</p>
      </header>
      <p className="packing-source">Settled sales imported {packingDate(manifest.importedAt)}. Check current order status and shipment assignments in Whatnot before packing.</p>
      {bins.map(bin => <section key={bin.number} className="packing-bin">
        <h2>Bin {String(bin.number).padStart(2, "0")} <span>{bin.buyer ? "@" + bin.buyer : "Buyer missing · verify order"}</span></h2>
        {bin.shipments.map(shipment => <div key={shipment.id} className="packing-shipment">
          <h3>{shipment.id ? "Shipment " + shipment.id : "Shipment missing · verify in Whatnot"}</h3>
          <ul>{shipment.items.map(item => <li key={item.id}>
            <span aria-hidden="true" className="packing-box" />
            <div><strong>{item.title || "Untitled item"}</strong><small>Order {item.orderId}{item.sku ? " · SKU " + item.sku : ""}</small>
              {item.photoUrl && <a href={item.photoUrl} target="_blank" rel="noreferrer" className="packing-photo">
                <Image src={item.photoUrl} alt={"Sale photo for order " + item.orderId} unoptimized loading="eager" width={180} height={110} /></a>}
              {item.refund && <strong className="packing-hold">Hold · review refund in Whatnot</strong>}
            </div>
            <span className="packing-qty">Qty {item.quantity}</span><span>{money(item.sales, item.currency)}</span>
          </li>)}</ul>
        </div>)}
      </section>)}
    </article>
  </div>;
}
