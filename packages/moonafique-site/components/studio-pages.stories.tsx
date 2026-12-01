import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import CreationsPage from "@/app/creations/page";
import CustomsPage from "@/app/customs/page";
import QualityPage from "@/app/quality/page";
import RefundPage from "@/app/refund/page";
import ShippingPage from "@/app/shipping/page";
import { LiveShowsPageView } from "./live-shows-page";

const meta = {
  title: "First release/Studio pages",
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <main onSubmitCapture={event => { event.preventDefault(); event.stopPropagation(); }}><Story /></main>],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Creations: Story = { render: () => <CreationsPage /> };
export const Customs: Story = { render: () => <CustomsPage /> };
export const LiveShows: Story = { render: () => <LiveShowsPageView initialNow="2026-11-24T12:00:00Z" /> };
export const Quality: Story = { render: () => <QualityPage /> };
export const Refunds: Story = { render: () => <RefundPage /> };
export const Shipping: Story = { render: () => <ShippingPage /> };
