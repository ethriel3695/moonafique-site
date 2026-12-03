import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { NextShowCardView } from "./live-shows";
import { allShowsUrl, type LiveShow } from "@/lib/live-shows";

const poster = new URL("../.storybook/fixtures/pop-up-palooza.jpg", import.meta.url).href;
// Keep the displayed Mountain date and time identical across builds.
const now = new Date("2026-12-01T19:24:00Z");
const show: LiveShow = {
  id: "eb366582-c9c3-4d2b-9c46-c9a7f8ad3a37",
  href: "https://www.whatnot.com/live/eb366582-c9c3-4d2b-9c46-c9a7f8ad3a37",
  title: "Pop-Up-Palooza", description: "Open the show on Whatnot for the details and a reminder.",
  startsAt: "2026-12-02T19:24:00Z", status: "scheduled", series: "collectibles", thumbnailUrl: poster,
};
const schedule = { state: "current", shows: [show], trustLiveStatus: true } as const satisfies
  React.ComponentProps<typeof NextShowCardView>["schedule"];

const meta = {
  component: NextShowCardView,
  args: { now, schedule },
  decorators: [(Story) => <main><Story /></main>],
  parameters: { a11y: { test: "error" } },
} satisfies Meta<typeof NextShowCardView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const HomepagePoster: Story = {
  args: { compact: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByAltText("Whatnot poster for Pop-Up-Palooza")).toBeInTheDocument();
  },
};
export const LiveShowsPoster: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Whatnot poster for Pop-Up-Palooza" })).toBeVisible();
    await expect(canvas.getByText(/Wed, Dec 2, 2026/)).toHaveTextContent("12:24 PM MST");
    await expect(canvas.getByRole("link", { name: /Bookmark on Whatnot/ })).toHaveAttribute("href", show.href);
  },
};
export const WithoutPoster: Story = {
  args: { schedule: { ...schedule, shows: [{ ...show, thumbnailUrl: undefined }] } },
};
export const LiveNow: Story = {
  args: { schedule: { ...schedule, shows: [{ ...show, status: "live", startsAt: null }] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Live now on Whatnot")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Watch on Whatnot/ })).toHaveAttribute("href", show.href);
  },
};
export const ScheduleUnavailable: Story = {
  args: { schedule: { state: "unavailable", shows: [], trustLiveStatus: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Meet us on Whatnot." })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Find shows on Whatnot/ })).toHaveAttribute("href", allShowsUrl);
  },
};
