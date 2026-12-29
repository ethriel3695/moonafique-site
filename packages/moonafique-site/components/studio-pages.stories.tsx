import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import CreationsPage from "@/app/creations/page";
import { CommissionsPage } from "./customs/commissions-page";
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
export const Customs: Story = {
  render: () => <CommissionsPage />,
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("heading", { name: /^Commissions$/ })).toBeVisible();
    await expect(canvas.getByText("Waitlist Now Open", { exact: true })).toBeVisible();
    await expect(canvas.getByText("We take up to a certain number of active commissions at a time.")).toBeVisible();
    await expect(canvas.queryByText(/commission slots open|up to 15 active commissions/)).not.toBeInTheDocument();
    await expect(canvas.getByText("By quote")).toBeVisible();
    await expect(canvas.getByText("From $35")).toBeVisible();
    await expect(canvas.getByText("From $55")).toBeVisible();
    await expect(canvas.getByText("From $125")).toBeVisible();
    await expect(canvas.getAllByText("From $95")).toHaveLength(2);
    await expect(canvas.getByText("From $30")).toBeVisible();
    const details = canvas.getByText(/You get the original art card/);
    await expect(details).not.toBeVisible();
    await userEvent.click(canvas.getByText("Original pet portrait ACEO", { exact: true }));
    await expect(details).toBeVisible();
    await expect(canvas.getByText(/doesn’t place an order or reserve a spot/)).toBeVisible();
    await expect(canvas.getByText(/doesn’t place an order or reserve a spot/).nextElementSibling)
      .toHaveTextContent(/^We reserve the right to refuse your commission for any reason.*we can provide a referral\.$/);
    await expect(canvas.getByRole("form", { name: "Custom request" })).toBeVisible();
  },
};
export const CustomsSandbox: Story = {
  render: () => <CommissionsPage sandbox />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("note")).toHaveTextContent("Requests here go to a separate test queue.");
    await expect(canvas.getByText("Waitlist Now Open", { exact: true })).toBeVisible();
  },
};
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
