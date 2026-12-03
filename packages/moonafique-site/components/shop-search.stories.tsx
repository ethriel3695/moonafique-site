import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { homepageModes } from "../.storybook/modes";
import { ShopSearch } from "./shop-search";

const meta = {
  component: ShopSearch,
  args: { label: "Search featured pieces", searchQuery: "Grimm" },
  parameters: { a11y: { test: "error" } },
} satisfies Meta<typeof ShopSearch>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RefineSearch: Story = {
  // Exercise the active clear and submit controls at the narrowest supported width.
  parameters: { chromatic: { modes: { "small mobile": homepageModes["small mobile"] } } },
  play: async ({ canvas, userEvent }) => {
    const form = canvas.getByRole<HTMLFormElement>("search", { name: "Search featured pieces" });
    const input = canvas.getByRole("searchbox", { name: "Search featured pieces" });
    await expect(input).toHaveValue("Grimm");
    await expect(form).toHaveAttribute("action", "/#shop");
    await expect(form.method).toBe("get");
    await expect(canvas.getByRole("link", { name: "Clear search" })).toHaveAttribute("href", "/#shop");

    const submitted = fn();
    function captureSubmission(event: SubmitEvent) {
      event.preventDefault();
      submitted(new FormData(form).get("search"));
    }
    form.addEventListener("submit", captureSubmission);
    try {
      await userEvent.clear(input);
      await userEvent.type(input, "painted Grimm{Enter}");
      await userEvent.click(canvas.getByRole("button", { name: "Search" }));
      await expect(submitted).toHaveBeenCalledTimes(2);
      await expect(submitted).toHaveBeenNthCalledWith(1, "painted Grimm");
      await expect(submitted).toHaveBeenNthCalledWith(2, "painted Grimm");
    } finally {
      form.removeEventListener("submit", captureSubmission);
    }
  },
};
