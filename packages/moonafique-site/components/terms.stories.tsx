import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import TermsOfServicePage, { metadata } from "@/app/terms/page";

const meta = {
  component: TermsOfServicePage,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof TermsOfServicePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const heading = canvas.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    await expect(metadata.title).toBe(`${heading.textContent} | Moonafique`);
  },
};
