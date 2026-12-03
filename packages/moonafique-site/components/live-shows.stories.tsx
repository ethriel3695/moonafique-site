import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { NextShowCardView } from "./live-shows";
import { allShowsUrl } from "@/lib/live-shows";
import { fixedNow, posterShow } from "../.storybook/fixtures/live-shows";

const schedule = { state: "current", shows: [posterShow], trustLiveStatus: true } as const satisfies
  React.ComponentProps<typeof NextShowCardView>["schedule"];

const meta = {
  component: NextShowCardView,
  args: { now: fixedNow, schedule },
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
    await expect(canvas.getByRole("link", { name: /Bookmark on Whatnot/ })).toHaveAttribute("href", posterShow.href);
  },
};
export const WithoutPoster: Story = {
  args: { schedule: { ...schedule, shows: [{ ...posterShow, thumbnailUrl: undefined }] } },
};
export const LiveNow: Story = {
  args: { schedule: { ...schedule, shows: [{ ...posterShow, status: "live", startsAt: null }] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Live now on Whatnot")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Watch on Whatnot/ })).toHaveAttribute("href", posterShow.href);
  },
};
export const ScheduleUnavailable: Story = {
  args: { schedule: { state: "unavailable", shows: [], trustLiveStatus: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Meet us on Whatnot." })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Find shows on Whatnot/ })).toHaveAttribute("href", allShowsUrl);
  },
};
