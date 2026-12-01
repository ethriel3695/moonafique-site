import type { AnalyticsSnapshot, LedgerRow } from "./model";

export type PackingShow = { id: string; title: string; start: string };
export type PackingItem = Pick<LedgerRow, "id" | "orderId" | "title" | "sku" | "quantity" | "sales" | "currency"> & { refund: boolean; photoUrl?: string };
export type PackingBin = { number: number; buyer: string; shipments: { id: string; items: PackingItem[] }[] };
export type Manifest = { show: PackingShow; bins: PackingBin[]; units: number; orders: number; importedAt: string };

export function packingShows(snapshot: AnalyticsSnapshot): PackingShow[] {
  const shows = new Map(snapshot.shows.map(show => [show.id, show]));
  const available = new Map<string, PackingShow>();
  for (const row of snapshot.ledger) {
    if (row.type !== "ORDER_EARNINGS" || !row.showId) continue;
    const show = shows.get(row.showId);
    const start = show?.start ?? row.orderAt ?? row.at;
    const previous = available.get(row.showId);
    if (!previous || start < previous.start) {
      available.set(row.showId, { id: row.showId, title: show?.title || row.showTitle || "Untitled show", start });
    }
  }
  return [...available.values()].sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id));
}

export function packingManifest(snapshot: AnalyticsSnapshot, show: PackingShow, photoIds = new Set<string>()): Manifest {
  const refunded = new Set(snapshot.ledger.filter(row => row.type.includes("REFUND") && row.orderId).map(row => row.orderId));
  const sales = snapshot.ledger.filter(row => row.showId === show.id && row.type === "ORDER_EARNINGS")
    .sort((a, b) => (a.orderAt ?? a.at).localeCompare(b.orderAt ?? b.at) || a.id.localeCompare(b.id));
  const bins = new Map<string, PackingBin>();
  const orders = new Set<string>();
  let units = 0;
  for (const row of sales) {
    const buyer = row.buyer.trim();
    const key = buyer ? "buyer:" + buyer.toLowerCase() : "unassigned:" + row.orderId;
    let bin = bins.get(key);
    if (!bin) {
      bin = { number: bins.size + 1, buyer, shipments: [] };
      bins.set(key, bin);
    }
    let shipment = bin.shipments.find(entry => entry.id === row.shipmentId);
    if (!shipment) {
      shipment = { id: row.shipmentId, items: [] };
      bin.shipments.push(shipment);
    }
    const { id, orderId, title, sku, quantity, sales, currency } = row;
    shipment.items.push({ id, orderId, title, sku, quantity, sales, currency, refund: refunded.has(orderId),
      ...(photoIds.has(orderId) ? { photoUrl: "/admin/whatnot/photos/" + encodeURIComponent(orderId) } : {}) });
    units += quantity;
    orders.add(orderId);
  }
  return { show, bins: [...bins.values()], units, orders: orders.size, importedAt: snapshot.importedAt };
}

export const packingDate = (value: string) => new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Boise", month: "short", day: "numeric", year: "numeric",
}).format(new Date(value));
