import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { WhatnotReviews } from "./whatnot-reviews";

const meta = { component: WhatnotReviews } satisfies Meta<typeof WhatnotReviews>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SelectedReviews: Story = {
  play: async ({ canvas }) => {
    const cards = canvas.getAllByRole("listitem");
    await expect(cards).toHaveLength(3);
    for (const card of cards) {
      const review = within(card);
      await expect(review.getByRole("img", { name: "5 out of 5 stars" })).toBeVisible();
      await expect(review.getByRole("blockquote")).toBeVisible();
      await expect(review.getByRole("time").getAttribute("datetime")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      await expect(review.queryByRole("link")).not.toBeInTheDocument();
    }
    await expect(canvas.getByRole("link", { name: "Read all reviews on Whatnot" }))
      .toHaveAttribute("href", "https://www.whatnot.com/user/moonafique/reviews");
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: SelectedReviews.play,
};
