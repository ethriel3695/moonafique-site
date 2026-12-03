import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import CreationsPage from "@/app/creations/page";
import CustomsPage from "@/app/customs/page";
import QualityPage from "@/app/quality/page";
import RefundPage from "@/app/refund/page";
import ShippingPage from "@/app/shipping/page";
import { LiveShowsPageView } from "./live-shows-page";
import { LiveShowsContext } from "./live-shows-provider";
import { liveShowsFixture } from "../.storybook/fixtures/live-shows";
import { expect } from "storybook/test";

const meta = {
  title: "First release/Studio pages",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <main onSubmitCapture={event => { event.preventDefault(); event.stopPropagation(); }}><Story /></main>],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Creations: Story = { render: () => <CreationsPage /> };
export const Customs: Story = { render: () => <CustomsPage /> };
export const LiveShows: Story = {
  render: () => (
    <LiveShowsContext.Provider value={liveShowsFixture}>
      <LiveShowsPageView initialNow={liveShowsFixture.fixedNow.toISOString()} />
    </LiveShowsContext.Provider>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Pop-Up-Palooza" })).toBeVisible();
    await expect(canvas.getByText(/Wed, Dec 2, 2026/)).toHaveTextContent("12:24 PM MST");
    await expect(canvas.getByRole("status")).toHaveTextContent("Tue, Dec 1, 2026 at 12:24 PM MST");
  },
};
export const Quality: Story = { render: () => <QualityPage /> };
export const Refunds: Story = { render: () => <RefundPage /> };
export const Shipping: Story = { render: () => <ShippingPage /> };
