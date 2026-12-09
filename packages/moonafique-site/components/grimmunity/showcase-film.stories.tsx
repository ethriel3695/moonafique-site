import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { FilmPlaybackContext, GrimShowcaseFilm } from "./showcase-film";

const meta = {
  component: GrimShowcaseFilm,
  parameters: { layout: "centered" },
} satisfies Meta<typeof GrimShowcaseFilm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ShowcaseFilm: Story = {
  // Chromatic uses the poster globally. CapturePoster also checks its controls.
  parameters: { chromatic: { disableSnapshot: true } },
};

export const CapturePoster: Story = {
  decorators: [
    (Story) => <FilmPlaybackContext.Provider value="poster"><Story /></FilmPlaybackContext.Provider>,
  ],
  play: async ({ canvas }) => {
    const poster = canvas.getByRole("img", { name: /Grimmension Dimension: August through October/ });
    await expect(poster).toHaveAttribute("src", "/showcase/grim-of-the-month-film-poster.jpg");
    await expect(canvas.getByRole("button", { name: "Play video" })).toBeVisible();
  },
};
