import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { ProductList } from "./product-list";

const meta = {
  component: ProductList,
  args: { initialList: { data: [], has_more: false } },
  parameters: { a11y: { test: "error" } },
} satisfies Meta<typeof ProductList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NoMatches: Story = {
  args: { searchQuery: "fox" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("searchbox", { name: "Search our prints" })).toHaveValue("fox");
    await expect(canvas.getByRole("status")).toHaveTextContent("No prints match “fox”.");
    await expect(canvas.getByRole("link", { name: "Clear search" })).toHaveAttribute("href", "/#shop");
  },
};

export const EmptyShop: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("There are no prints in the shop right now.");
    await expect(canvas.getByRole("link", { name: "Explore collections" })).toHaveAttribute("href", "/#collections");
  },
};

export const ServiceUnavailable: Story = {
  args: { initialList: undefined, searchQuery: "fox" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("We couldn’t load the collection.");
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeEnabled();
    await expect(canvas.getByRole("searchbox")).toHaveValue("fox");
  },
};
