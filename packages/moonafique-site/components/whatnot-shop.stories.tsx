import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { WhatnotShop } from "./whatnot-shop";

const lyre = {
  note: "A strung, hand-painted instrument that glows under black light.",
  id: "lyre", title: "The Devil’s Favorite Lyre", image: "/showcase/devils-favorite-lyre-glow.jpg",
  href: "https://www.whatnot.com/listing/TGlzdGluZ05vZGU6MjM5ODE4MzIyMg==",
};
const grimm = {
  note: "Open the scheduled show on Whatnot to pre-bid.",
  id: "grimm", title: "Hand-painted Candycane Grimm and pet", image: null,
  href: "https://www.whatnot.com/listing/TGlzdGluZ05vZGU6MjYwNDQ2OTc2Mw==",
};
const snowbunny = {
  id: "685750743", title: "Hand-painted Snowbunny Grimm and pet bunny",
  note: "We painted Snowbunny for our December 5 Grimmension Dimension, and a little pet bunny comes along. Open the listing in the Whatnot app to pre-bid.",
  image: "https://images.whatnot.com/fit-in/3840x0/filters:format(webp)/listings%2F0-First-4afda836-80d3-4999-8efd-91cc0e7f532b.jpeg",
  href: "https://www.whatnot.com/listing/TGlzdGluZ05vZGU6MjY2MzY1NzEwMw%3D%3D",
};
const meta = {
  component: WhatnotShop,
  args: { pieces: [snowbunny, lyre, grimm] },
  parameters: { a11y: { test: "error" } },
} satisfies Meta<typeof WhatnotShop>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Featured: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: /Snowbunny/ })).toHaveAttribute("href", snowbunny.href);
    await expect(canvas.getByRole("link", { name: /favorite lyre/i })).toHaveAttribute("href", lyre.href);
  },
};
export const SearchMatch: Story = {
  args: { searchQuery: "GRIMM" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("2 featured pieces match “GRIMM”.");
    await expect(canvas.getByRole("heading", { name: grimm.title })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Candycane/ })).toHaveTextContent("Photo unavailable");
    await expect(canvas.queryByRole("heading", { name: lyre.title })).not.toBeInTheDocument();
  },
};
export const BrokenPhoto: Story = {
  args: { pieces: [lyre, { ...grimm, image: "data:image/png;base64,YmFk" }] },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Photo unavailable")).toBeVisible();
    const brokenCard = canvas.getByRole("link", { name: /Candycane/ });
    const photoCard = canvas.getByRole("link", { name: /favorite lyre/i });
    await expect(brokenCard).toHaveAttribute("href", grimm.href);

    const titleOffset = (title: string, card: HTMLElement) =>
      canvas.getByRole("heading", { name: title }).getBoundingClientRect().top - card.getBoundingClientRect().top;
    await expect(titleOffset(grimm.title, brokenCard)).toBeCloseTo(titleOffset(lyre.title, photoCard), 0);
  },
};
export const NoMatches: Story = {
  args: { searchQuery: "dinosaur" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("No featured pieces match “dinosaur”.");
    await expect(canvas.getByRole("link", { name: "Clear search" })).toHaveAttribute("href", "/#shop");
    await expect(canvas.getByRole("link", { name: "Browse the full Whatnot shop" })).toHaveAttribute("href", "https://www.whatnot.com/user/moonafique/shop");
  },
};
export const NoFeaturedPieces: Story = {
  args: { pieces: [], searchQuery: "Grimm" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("There are no featured pieces right now.");
  },
};
export const ServiceUnavailable: Story = {
  args: { pieces: null, searchQuery: "Grimm" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("We couldn’t load our featured pieces.");
  },
};
