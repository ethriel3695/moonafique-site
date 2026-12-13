import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, within } from "storybook/test";
import { OfferView } from "./views";
import { FilmPlaybackContext, filmSource } from "./showcase-film";
import {
  StoryFrame,
  storyAvailability,
  storyEdition,
  storyNow,
  storyProgram,
} from "./story-fixtures";

const meta = {
  title: "Memberships/Offer and availability",
  component: OfferView,
  parameters: {
    controls: { include: ["club", "interestEnabled"] },
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "The separate Grimmunity and ACEO membership pages with fixed November example dates. Compare each collection’s tiers, enrollment, and availability without connecting billing.",
      },
    },
  },
  decorators: [
    (Story) => (
      <StoryFrame>
        <Story />
      </StoryFrame>
    ),
  ],
  render: (args) => <OfferView {...args} fixture />,
  args: {
    club: "grimm",
    program: storyProgram,
    edition: storyEdition,
    now: storyNow,
    availability: storyAvailability,
  },
  argTypes: {
    club: { control: "radio", options: ["grimm", "aceo"] },
    fixture: { control: false },
    now: { control: false },
  },
} satisfies Meta<typeof OfferView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const EnrollmentClosed: Story = {
  args: { program: { ...storyProgram, enabled: false }, interestEnabled: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pathCard = within(canvas.getByRole("heading", { name: "The Grimm Path" }).closest("article")!);
    const collectionCard = within(canvas.getByRole("heading", { name: "Grimmoire Collection" }).closest("article")!);
    await expect(pathCard.getByText(/gradient or two-toned jacket and a new ear style/)).toBeVisible();
    await expect(pathCard.getByText(/Pants and boots may be solid colors/)).toBeVisible();
    await expect(pathCard.getByText("Two different pets")).toBeVisible();
    await expect(collectionCard.getByText(/This isn’t the Grimm of the Month\..*custom-painted Grimm completely unique to this subscription/)).toBeVisible();
    await expect(
      canvas.queryByRole("heading", { name: "ACEO Prints" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Explore ACEOs" }),
    ).toHaveAttribute("href", "/aceos");
  },
};
export const EnrollmentOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("radio")).toHaveLength(2);
    await expect(
      canvas.getByRole("radio", { name: "The Grimm Path" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("radio", { name: "ACEO Prints" }),
    ).not.toBeInTheDocument();
  },
};
export const BetweenSignupWindows: Story = {
  args: { rolling: true, now: new Date(storyEdition.period_close.getTime() - 60_000) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radio", { name: "The Grimm Path" })).toBeVisible();
    await expect(canvas.getByRole("radio", { name: "Grimmoire Collection" })).toBeEnabled();
  },
};

export const RollingEnrollmentPaused: Story = {
  args: { rolling: true, program: { ...storyProgram, enabled: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Enrollment paused")).toBeVisible();
    await expect(canvas.queryByRole("radio")).not.toBeInTheDocument();
  },
};

export const AlreadyHasGrimmMembership: Story = {
  args: { existingMembershipName: "Grimmoire Collection" },
  loaders: [async ({ abortSignal }) => {
    const response = await fetch(filmSource, { signal: abortSignal });
    if (!response.ok) throw new Error(`Could not load the Grimmfest film (HTTP ${response.status})`);
    return { film: await response.blob() };
  }],
  beforeEach: ({ loaded }) => {
    const source = URL.createObjectURL(loaded.film);
    loaded.filmUrl = source;
    return () => URL.revokeObjectURL(source);
  },
  decorators: [
    (Story, { loaded }) => (
      <FilmPlaybackContext.Provider value={{ manualSource: loaded.filmUrl }}>
        <Story />
      </FilmPlaybackContext.Provider>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Grimmoire Collection is already on your account."),
    ).toBeVisible();
    await expect(canvas.queryByRole("radio")).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Manage my membership" }),
    ).toHaveAttribute("href", "/account/grimmunity");

    const video = canvas.getByLabelText<HTMLVideoElement>(/Grimmfest: August through October/);
    await expect(video).toBeInstanceOf(HTMLVideoElement);
    // The native timeline paints buffered progress even while the film is paused.
    await waitFor(async () => {
      await expect(video.readyState).toBeGreaterThanOrEqual(HTMLMediaElement.HAVE_CURRENT_DATA);
      await expect(video.duration).toBeGreaterThan(0);
      await expect(video.buffered.length).toBe(1);
      await expect(video.buffered.start(0)).toBe(0);
      await expect(video.buffered.end(0)).toBeCloseTo(video.duration, 2);
    }, { timeout: 10_000 });
    await expect(video.controls).toBe(true);
    await expect(video.paused).toBe(true);
    await expect(video.currentTime).toBe(0);
  },
};
export const ACEOEnrollmentClosed: Story = {
  args: {
    club: "aceo",
    program: { ...storyProgram, enabled: false },
    interestEnabled: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const printsCard = within(canvas.getByRole("heading", { name: "ACEO Prints" }).closest("article")!);
    await expect(printsCard.getByText(/^We send you PRINTS of original art by the Moonafique family\..*each featuring a different piece of art/)).toBeVisible();
    await expect(printsCard.getByText("Two PRINTS delivered each month")).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: "ACEO Originals" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("heading", { name: "The Grimm Path" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("heading", {
        name: "A little look into our Grim world.",
      }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Explore Grimmunity" }),
    ).toHaveAttribute("href", "/grimmunity");
  },
};
export const ACEOEnrollmentOpen: Story = {
  args: { club: "aceo" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("radio")).toHaveLength(2);
    await expect(
      canvas.getByRole("radio", { name: "ACEO Prints" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("radio", { name: "The Grimm Path" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByText(/Grimmoire Collection: 12 members/),
    ).not.toBeInTheDocument();
  },
};
export const ACEOYearRound: Story = {
  args: { club: "aceo", rolling: true, now: new Date(storyEdition.period_close.getTime() - 60_000) },
  play: async ({ canvas, userEvent }) => {
    const originals = canvas.getByRole("radio", { name: "ACEO Originals" });
    await expect(canvas.getByRole("radio", { name: "ACEO Prints" })).toBeEnabled();
    await userEvent.click(originals);
    await expect(originals).toBeChecked();
  },
};

export const ACEOSignupsPaused: Story = {
  args: { club: "aceo", rolling: true, program: { ...storyProgram, enabled: false } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/We’ve paused new ACEO memberships/)).toBeVisible();
    await expect(canvas.queryByRole("radio")).not.toBeInTheDocument();
  },
};

export const LastKeeperPlace: Story = {
  args: {
    availability: {
      ...storyAvailability,
      grimm_keeper: { full: false, remaining: 1 },
    },
  },
};
export const KeeperVaulted: Story = {
  args: {
    availability: {
      ...storyAvailability,
      grimm_keeper: { full: true, remaining: 0 },
    },
  },
};
export const ACEOPrintsFull: Story = {
  args: {
    club: "aceo",
    availability: {
      ...storyAvailability,
      aceo_prints: { full: true, remaining: 0 },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radio", { name: "ACEO Prints" })).toBeDisabled();
    await expect(canvas.getByRole("radio", { name: "ACEO Originals" })).toBeEnabled();
  },
};
export const ACEOOriginalsFull: Story = {
  args: {
    club: "aceo",
    availability: {
      ...storyAvailability,
      aceo_originals: { full: true, remaining: 0 },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("radio", { name: "ACEO Originals" })).toBeDisabled();
    await expect(canvas.getByRole("radio", { name: "ACEO Prints" })).toBeEnabled();
  },
};
export const BothACEOTiersFull: Story = {
  args: {
    club: "aceo",
    availability: {
      aceo_prints: { full: true, remaining: 0 },
      aceo_originals: { full: true, remaining: 0 },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "All membership spots are taken." })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Sign in to continue" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("radio")).not.toBeInTheDocument();
  },
};
export const OnlyStarterAvailable: Story = {
  // KeeperVaulted covers the same Grimm choices. ACEO capacity is on a separate page.
  parameters: { chromatic: { disableSnapshot: true } },
  args: {
    availability: {
      grimm_starter: { full: false, remaining: null },
      grimm_keeper: { full: true, remaining: 0 },
      aceo_prints: { full: true, remaining: 0 },
      aceo_originals: { full: true, remaining: 0 },
    },
  },
};
export const KeeperVaultedWhileEnrollmentClosed: Story = {
  args: {
    program: { ...storyProgram, enabled: false },
    availability: {
      ...storyAvailability,
      grimm_keeper: { full: true, remaining: 0 },
    },
  },
};
export const ACEOAvailabilityUnknown: Story = {
  args: {
    club: "aceo",
    program: { ...storyProgram, enabled: false },
    availability: {},
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("24 spots")).toBeVisible();
    await expect(canvas.queryByText(/spots left/)).not.toBeInTheDocument();
  },
};

export const GrimmoireAddOns: Story = {
  args: {
    rolling: true, now: new Date("2026-10-15T12:00:00Z"), firstMonth: "2026-11",
    program: { ...storyProgram, billing_policy: "notice_shipping_v1" },
    keeperReleases: [{ month: "2026-11" }, { month: "2026-10" }],
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByRole("checkbox", { name: /Add October/ })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("radio", { name: "Grimmoire Collection" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: /Add October/ }));
    await expect(canvas.getByText("One-time extras · $30.00")).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "The Grimm Path" }));
    await expect(canvas.queryByRole("checkbox", { name: /Add October/ })).not.toBeInTheDocument();
  },
};
