import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { LiveShowsProvider } from "./live-shows-provider";
import { NextShowCard } from "./live-shows";
import type { LiveShow } from "@/lib/live-shows";

const poster = new URL("../.storybook/fixtures/pop-up-palooza.jpg", import.meta.url).href;
const now = new Date();
const show: LiveShow = {
  id: "eb366582-c9c3-4d2b-9c46-c9a7f8ad3a37",
  href: "https://www.whatnot.com/live/eb366582-c9c3-4d2b-9c46-c9a7f8ad3a37",
  title: "Pop-Up-Palooza", description: "Open the show on Whatnot for the details and a reminder.",
  startsAt: new Date(now.getTime() + 86_400_000).toISOString(), status: "scheduled", series: "collectibles",
};

const meta = {
  component: NextShowCard,
  args: { initialNow: now.toISOString() },
  decorators: [(Story, { parameters }) => (
    <main>
      <LiveShowsProvider initialSchedule={{
        syncedAt: now.toISOString(),
        shows: [{ ...show, thumbnailUrl: parameters.withoutPoster ? undefined : poster }],
      }}>
        <Story />
      </LiveShowsProvider>
    </main>
  )],
} satisfies Meta<typeof NextShowCard>;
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
  },
};
export const WithoutPoster: Story = { parameters: { withoutPoster: true } };
