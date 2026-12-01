import { expect, it } from "vitest";
import { ledger, snapshot } from "./fixtures";
import { packingManifest, packingShows } from "../../lib/whatnot-analytics/packing";

it("assigns first-sale bins consistently and preserves shipment splits, quantities and refund holds", () => {
  const first = ledger({ id: "a", orderId: "first", buyer: "Quill", quantity: 2 });
  const second = ledger({ id: "b", orderId: "second", buyer: "quill", shipmentId: "split" });
  const third = ledger({ id: "c", orderId: "third", buyer: "", sales: 0 });
  const fourth = ledger({ id: "d", orderId: "fourth", buyer: "" });
  const data = snapshot({ ledger: [fourth, third, second, first, ledger({ type: "REFUND", showId: "", orderId: "second" }), ledger({ type: "TIP" }), ledger({ showId: "" })] });
  const shows = packingShows(data);
  expect(shows).toHaveLength(1);
  const sheet = packingManifest(data, shows[0]);
  expect(sheet).toMatchObject({ orders: 4, units: 5 });
  expect(sheet.bins.map(bin => bin.buyer)).toEqual(["Quill", "", ""]);
  expect(sheet.bins[0].shipments.map(s => s.id)).toEqual([first.shipmentId, "split"]);
  expect(sheet.bins[0].shipments[1].items[0].refund).toBe(true);
  expect(sheet.bins[1].shipments[0].items[0].sales).toBe(0);
  expect(packingManifest({ ...data, ledger: data.ledger.toReversed() }, shows[0])).toEqual(sheet);
});

it("attaches the saved photo only to lines belonging to the photographed order", () => {
  const data = snapshot({ ledger: [
    ledger({ id: "1", orderId: "101", buyer: "a" }), ledger({ id: "2", orderId: "102", buyer: "a" }),
    ledger({ id: "3", orderId: "103", buyer: "b" }),
  ] });
  const manifest = packingManifest(data, packingShows(data)[0], new Set(["102"]));
  const rows = manifest.bins.flatMap(bin => bin.shipments.flatMap(s => s.items));
  expect(rows.map(row => row.photoUrl)).toEqual([undefined, "/admin/whatnot/photos/102", undefined]);
});
