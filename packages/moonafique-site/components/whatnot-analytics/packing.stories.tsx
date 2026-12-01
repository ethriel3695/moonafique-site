import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, spyOn } from "storybook/test";
import { PackingView } from "./packing";
import { StaffFrame } from "./staff-frame";
import type { Manifest } from "@/lib/whatnot-analytics/packing";
import "./packing.css";

const show = { id: "sample", title: "Studio art card sale", start: "2026-11-03T22:00:00Z" };
const other = { ...show, id: "other", title: "Grimm collectors" };
const item = { id: "line-1", orderId: "10021", title: "Violet fox art card", sku: "FOX-1", quantity: 1, currency: "USD", sales: 1200, refund: false };
const manifest: Manifest = { show, importedAt: "2026-11-05T18:30:00Z", orders: 3, units: 4, bins: [
  { number: 1, buyer: "samplecollector", shipments: [
    { id: "S-701", items: [item] },
    { id: "S-705", items: [{ ...item, id: "line-2", orderId: "10025", title: "Silver moth print", sku: "", quantity: 2, sales: 2400 }] },
  ] },
  { number: 2, buyer: "sampleartist", shipments: [{ id: "S-702", items: [{ ...item, id: "line-3", orderId: "10022" }] }] },
] };
const meta = { component: PackingView, args: { shows: [show, other], manifest },
  decorators: [Story => <StaffFrame><Story /></StaffFrame>],
} satisfies Meta<typeof PackingView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const RepeatBuyer: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("heading", { name: "Bin 01 @samplecollector" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Buyer bins & packing" })).toHaveAttribute("href", "/admin/whatnot/packing");
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Past show" }), "other");
    await expect(canvas.getByRole("combobox")).toHaveValue("other");
    await userEvent.selectOptions(canvas.getByRole("combobox"), "sample");
    const print = spyOn(window, "print").mockImplementation(() => {});
    try {
      await userEvent.click(canvas.getByRole("button", { name: "Print / save PDF" }));
      await expect(print).toHaveBeenCalledOnce();
    } finally { print.mockRestore(); }
  },
};
export const NeedsVerification: Story = { args: { manifest: { ...manifest, orders: 1, units: 1, bins: [
  { number: 1, buyer: "", shipments: [{ id: "", items: [{ ...item, refund: true }] }] },
] } } };
export const NoImportedShows: Story = { args: { shows: [], manifest: null } };

export const OrderPhoto: Story = { args: { manifest: { ...manifest, orders: 2, units: 2, bins: [
  { number: 1, buyer: "samplecollector", shipments: [{ id: "S-701", items: [{ ...item, title: "Duck art card", sku: "DUCK-1", photoUrl: "/showcase/megan-jess-duck-aceo.jpg" }] }] },
  manifest.bins[1],
] } }, play: async ({ canvas }) => {
  await expect(canvas.getByRole("img", { name: "Sale photo for order 10021" })).toBeVisible();
  await expect(canvas.queryByRole("img", { name: "Sale photo for order 10022" })).not.toBeInTheDocument();
} };
