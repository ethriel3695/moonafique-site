import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, waitFor } from "storybook/test";
import { ContactPageView } from "./contact-page";
const meta = {
  title: "First release/Contact",
  component: ContactPageView,
  parameters: { layout: "fullscreen", a11y: { test: "error" } },
  args: { submitMessage: fn(async () => {}) },
} satisfies Meta<typeof ContactPageView>;
export default meta;
type Story = StoryObj<typeof meta>;
async function fill({ canvas, userEvent }: Parameters<NonNullable<Story["play"]>>[0]) {
  await userEvent.type(canvas.getByLabelText("Name"), "A Collector");
  await userEvent.type(
    canvas.getByLabelText("Email"),
    "collector@example.invalid",
  );
  await userEvent.type(
    canvas.getByLabelText("Subject"),
    "A question about a piece",
  );
  await userEvent.type(
    canvas.getByLabelText("Message"),
    "Could you tell me more about the painted finish?",
  );
}
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Commissions" })).toHaveAttribute("href", "/customs");
  },
};
export const Sent: Story = {
  play: async (context) => {
    const { args, canvas, userEvent } = context;
    await fill(context);
    await userEvent.tab(); // Privacy policy
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Send message" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");

    const heading = await canvas.findByRole("heading", { name: "Your message has been sent." });
    await expect(canvas.getByRole("status")).toContainElement(heading);
    await expect(heading).toHaveFocus();
    await expect(args.submitMessage).toHaveBeenCalledTimes(1);
  },
};
export const DeliveryFailure: Story = {
  args: {
    submitMessage: fn(async () => {
      throw new Error("We couldn’t send your message. Please try again.");
    }),
  },
  play: async (context) => {
    const { canvas, userEvent } = context;
    await fill(context);
    await userEvent.click(canvas.getByRole("button", { name: "Send message" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Your message is still in the form.",
    );
    await expect(canvas.getByLabelText("Message")).toHaveValue(
      "Could you tell me more about the painted finish?",
    );
    await expect(
      canvas.getByRole("button", { name: "Send message" }),
    ).toBeEnabled();
  },
};
export const Sending: Story = {
  args: { submitMessage: fn(() => new Promise<void>(() => {})) },
  play: async (context) => {
    const { canvas, userEvent } = context;
    await fill(context);
    await userEvent.click(canvas.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Sending…" })).toBeDisabled(),
    );
  },
};
