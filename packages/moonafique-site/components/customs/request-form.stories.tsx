import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, waitFor } from "storybook/test";
import { CustomRequestForm } from "./request-form";

const meta = {
  component: CustomRequestForm,
  args: { saveRequest: fn(async () => "STORY-REQUEST") },
  decorators: [(Story) => <main className="mx-auto max-w-2xl"><Story /></main>],
  parameters: { a11y: { test: "error" } },
} satisfies Meta<typeof CustomRequestForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DateAndOccasion: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const toggle = canvas.getByRole("checkbox", { name: /I have a date or occasion/ });
    await expect(canvas.queryByLabelText(/Requested date/)).not.toBeInTheDocument();
    await userEvent.click(toggle);
    await expect(canvas.getByLabelText(/Requested date/)).toBeRequired();
    await userEvent.type(canvas.getByRole("textbox", { name: /What’s the occasion/ }), "Birthday gift");
    await userEvent.click(toggle);
    await expect(canvas.queryByLabelText(/Requested date/)).not.toBeInTheDocument();
    await expect(canvas.queryByRole("textbox", { name: /What’s the occasion/ })).not.toBeInTheDocument();

    await userEvent.click(toggle);
    const date = canvas.getByLabelText(/Requested date/);
    const occasion = canvas.getByRole("textbox", { name: /What’s the occasion/ });
    await expect(occasion).toHaveValue("");
    await userEvent.type(date, "2027-09-18");
    await userEvent.type(occasion, "Anniversary gift");
    await expect(date).toHaveValue("2027-09-18");
    await expect(occasion).toHaveValue("Anniversary gift");
    await expect(args.saveRequest).not.toHaveBeenCalled();
  },
};

export const MissingContactMethod: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: /Your name/ }), "Avery");
    const idea = canvas.getByRole("textbox", { name: /Your request/ });
    await userEvent.type(idea, "A silver moth with violet wings.");
    await userEvent.click(canvas.getByRole("checkbox", { name: /I understand that requests/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Send custom request" }));

    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("Add an email address or Whatnot username so we can contact you.");
    await waitFor(() => expect(alert).toHaveFocus());
    await expect(idea).toHaveValue("A silver moth with violet wings.");
    await expect(args.saveRequest).not.toHaveBeenCalled();
  },
};

export const RejectedReferencePhoto: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const upload = canvas.getByLabelText("Choose reference photos");
    const damagedPhoto = new File(["incomplete image"], "moth-sketch.jpg", { type: "image/jpeg" });
    await userEvent.upload(upload, damagedPhoto);

    await expect(await canvas.findByRole("alert")).toHaveTextContent("We couldn’t open that photo. Try a different JPG, PNG, or WebP image.");
    await expect(canvas.getByRole("status")).toHaveTextContent("0 of 3 photos selected");
    await expect(upload).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Send custom request" })).toBeEnabled();
    await expect(args.saveRequest).not.toHaveBeenCalled();
  },
};
