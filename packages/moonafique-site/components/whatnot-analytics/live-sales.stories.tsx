import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, spyOn, waitFor } from "storybook/test";
import { LiveSales } from "./live-sales";
import type { LiveFeed, LiveSale } from "@/lib/whatnot-analytics/live-store";

const empty: LiveFeed = { recent: [], added: [], cursor: 0 };
const sale: LiveSale = { id: "10021", showId: "10101010-1111-4111-8111-000000000001", hasPhoto: false, seq: 1, soldAt: null, items: "1 × Silver moth print", buyer: "sampleartist",
  status: "pending_fulfillment", subtotal: "16", currency: "USD" };
const meta = {
  component: LiveSales,
  args: {
    initial: empty,
    configured: true,
    // Storybook restores each spy to its original implementation between stories.
    poll: fn<(cursor: number) => Promise<LiveFeed>>(async () => empty),
  },
} satisfies Meta<typeof LiveSales>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Waiting: Story = {
  play: async ({ args, canvas }) => {
    await waitFor(() => expect(args.poll).toHaveBeenCalledWith(0), { timeout: 5000 });
    await expect(args.poll.mock.results[0].value).resolves.toEqual(empty);
    await expect(canvas.getByRole("status")).toHaveTextContent("Listening. Waiting for the first signed show order.");
    await expect(canvas.getByText("No show orders received yet.")).toBeVisible();
  },
};
export const SigningSecretMissing: Story = { args: { configured: false } };
export const Preview: Story = { play: async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "Preview popup" }));
  await expect(canvas.getByText("Sample sale")).toBeVisible();
  await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
  await expect(canvas.queryByText("Sample sale")).not.toBeInTheDocument();
} };
export const NewOrder: Story = { args: { poll: fn(async (cursor: number) => {
  const row = { ...sale, soldAt: new Date().toISOString() };
  return { recent: [row], added: cursor ? [] : [row], cursor: 1 };
}) }, play: async ({ canvas }) => {
  await waitFor(() => expect(canvas.getByText("New Whatnot sale")).toBeVisible(), { timeout: 5000 });
} };
export const Reconnecting: Story = {
  args: { poll: fn(async () => { throw new Error("Offline"); }) },
  play: async ({ args, canvas }) => {
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Connection interrupted. Reconnecting…"), { timeout: 5000 });
    await expect(args.poll.mock.results[0].value).rejects.toThrow("Offline");
  },
};

export const ChooseShow: Story = { play: async ({ canvas, userEvent }) => {
  await userEvent.click(canvas.getByRole("button", { name: "Choose show tab" }));
  await expect(canvas.getByText(/Paste a Whatnot live show link/)).toBeVisible();
} };
const savedPhotoFeed: LiveFeed = { recent: [{ ...sale, hasPhoto: true }], added: [], cursor: sale.seq };
export const PhotoSaved: Story = {
  args: { initial: savedPhotoFeed, poll: fn(async () => savedPhotoFeed) },
  play: async ({ args, canvas }) => {
    await waitFor(() => expect(args.poll).toHaveBeenCalledWith(sale.seq), { timeout: 5000 });
    await expect(args.poll.mock.results[0].value).resolves.toEqual(savedPhotoFeed);
    await expect(canvas.getByRole("link", { name: "View sale photo" })).toHaveAttribute("href", "/admin/whatnot/photos/10021");
  },
};

// Use generated video frames so this story never opens the browser's tab picker.
export const CaptureOrder: Story = {
  args: { poll: fn(async (cursor: number) => {
    const at = document.querySelector("video")?.dataset.fixtureSaleTime;
    if (!at) return empty;
    const row = { ...sale, soldAt: at };
    return { recent: [row], added: cursor ? [] : [row], cursor: 1, serverTime: Date.now() };
  }) },
  play: async ({ canvas, userEvent }) => {
    const source = document.createElement("canvas");
    source.width = 160;
    source.height = 100;
    const ctx = source.getContext("2d")!;
    let shade = "red", tick = 0;
    function paint() {
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 160, 100);
      ctx.fillStyle = "white";
      ctx.fillText(String(++tick), 2, 12);
    }
    paint();
    const timer = setInterval(paint, 90);
    const stream = source.captureStream(12);
    const settings = spyOn(stream.getVideoTracks()[0], "getSettings").mockReturnValue({ displaySurface: "browser" });
    const picker = spyOn(navigator.mediaDevices, "getDisplayMedia").mockResolvedValue(stream);
    const originalFetch = window.fetch.bind(window);
    let captured = false;
    const upload = spyOn(window, "fetch").mockImplementation(async (url, options) => {
      if (url !== "/admin/whatnot/photos/10021") return originalFetch(url, options);
      const bitmap = await createImageBitmap(options!.body as Blob);
      const check = document.createElement("canvas").getContext("2d")!;
      check.drawImage(bitmap, 0, 0);
      const [red,,blue] = check.getImageData(50, 50, 1, 1).data;
      bitmap.close();
      captured = red > 190 && blue < 50 && new Headers(options!.headers).get("x-whatnot-show") === sale.showId;
      return new Response(null, { status: 204 });
    });
    try {
      await userEvent.type(canvas.getByRole("textbox", { name: "Whatnot show link" }), "https://www.whatnot.com/live/" + sale.showId);
      await userEvent.click(canvas.getByRole("button", { name: "Choose show tab" }));
      await userEvent.click(await canvas.findByRole("button", { name: /This is my show/ }));
      await expect(canvas.getByText("Sale photos on")).toBeVisible();
      const player = document.querySelector("video")!;
      const start = player.currentTime;
      await waitFor(() => expect(player.currentTime - start).toBeGreaterThan(1), { timeout: 5000 });
      player.dataset.fixtureSaleTime = new Date().toISOString();
      shade = "blue";
      await waitFor(() => expect(canvas.getByText("Order 10021 · Photo saved.")).toBeVisible(), { timeout: 8000 });
      await expect(captured).toBe(true);
      await userEvent.click(canvas.getByRole("button", { name: "Stop sharing" }));
      await expect(stream.getTracks()[0].readyState).toBe("ended");
    } finally {
      clearInterval(timer);
      stream.getTracks().forEach(track => track.stop());
      upload.mockRestore();
      picker.mockRestore();
      settings.mockRestore();
    }
  },
};
