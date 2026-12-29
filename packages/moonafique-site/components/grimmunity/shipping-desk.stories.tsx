import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { ShippingDesk } from "./views";
import { storyOrder, storyShippingLabel } from "./story-fixtures";
import type { PackingOrder } from "@/lib/grimmunity/queries";

const edition = { id: "dec", month: "2026-12", title: "December collection" };
const editions = [edition, { id: "nov", month: "2026-11", title: "November collection" }];
function packingOrder(ready: boolean): PackingOrder {
  const o = storyOrder(ready ? "grimm_keeper" : "grimm_starter", ready ? "ready" : "paid");
  const { id, state, address, address_snapshot, address_cutoff, locked_at, tracking_number,
    ship_by, title, preferences, tier_snapshot: { name, perks } } = o;
  return { id, state, address, address_snapshot, address_cutoff, locked_at, tracking_number,
    ship_by, title, preferences, tier_snapshot: { name, perks },
    shipping_label: ready ? storyShippingLabel() : null };
}
const meta = {
  component: ShippingDesk,
  parameters: { a11y: { test: "error" } },
  args: { data: { edition, editions, orders: [packingOrder(false), packingOrder(true)] },
    customs: false, fixture: true },
} satisfies Meta<typeof ShippingDesk>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ShippingOnly: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText(/Invoice |@|Whatnot business|Open custom request queue|Billing checks/i)).toBeNull();
    await expect(canvas.getByRole("button", { name: "Lock for packing" })).toBeDisabled();
    const selector = canvas.getByRole("combobox", { name: "Edition" });
    await userEvent.selectOptions(selector, "2026-11");
    await expect(selector).toHaveValue("2026-11");
  },
};
export const CustomsAndShipping: Story = {
  args: { customs: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open custom request queue" })).toHaveAttribute("href", "/admin/customs");
  },
};
export const EmptyEdition: Story = {
  args: { data: { edition, editions, orders: [] } },
};
