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
const serverClockAhead = 12_000;
const captureStory = (delayed: boolean): Story => ({
  args: { poll: fn(async (cursor: number) => {
    const at = document.querySelector("video")?.dataset.fixtureSaleTime;
    if (!at) return empty;
    const row = { ...sale, soldAt: at };
    const serverStartedAt = Date.now() + serverClockAhead;
    // Deliver the order over a slow network, then sync on a poll with a slow database read.
    if (delayed && cursor) await new Promise(resolve => setTimeout(resolve, 2100));
    const serverTime = Date.now() + serverClockAhead;
    if (delayed && !cursor) await new Promise(resolve => setTimeout(resolve, 2100));
    return { recent: [row], added: cursor ? [] : [row], cursor: 1, serverStartedAt, serverTime };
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
      if (shade === "red") ctx.fillText(String(++tick), 2, 12);
    }
    paint();
    const timer = setInterval(paint, 90);
    const stream = source.captureStream(12);
    const settings = spyOn(stream.getVideoTracks()[0], "getSettings").mockReturnValue({ displaySurface: "browser" });
    const picker = spyOn(navigator.mediaDevices, "getDisplayMedia").mockResolvedValue(stream);
    const originalFetch = window.fetch.bind(window);
    const uploads: { method?: string; type: string | null; show: string | null; frameAge: number; red: number; blue: number }[] = [];
    const upload = spyOn(window, "fetch").mockImplementation(async (url, options) => {
      if (url !== "/admin/whatnot/photos/10021") return originalFetch(url, options);
      const bitmap = await createImageBitmap(options!.body as Blob);
      const check = document.createElement("canvas").getContext("2d")!;
      check.drawImage(bitmap, 0, 0);
      const [red,,blue] = check.getImageData(50, 50, 1, 1).data;
      bitmap.close();
      const headers = new Headers(options!.headers);
      const saleTime = document.querySelector("video")!.dataset.fixtureSaleTime!;
      const frameAge = Date.parse(saleTime) - Date.parse(headers.get("x-frame-time") ?? "");
      uploads.push({ method: options!.method, type: headers.get("content-type"), show: headers.get("x-whatnot-show"), frameAge, red, blue });
      return new Response(null, { status: 204 });
    });
    try {
      await userEvent.type(canvas.getByRole("textbox", { name: "Whatnot show link" }), "https://www.whatnot.com/live/" + sale.showId);
      await userEvent.click(canvas.getByRole("button", { name: "Choose show tab" }));
      await userEvent.click(await canvas.findByRole("button", { name: /This is my show/ }));
      await waitFor(() => expect(canvas.getByText("Sale photos on")).toBeVisible(), { timeout: 5000 });
      const player = document.querySelector("video")!;
      player.dataset.fixtureSaleTime = new Date(Date.now() + serverClockAhead).toISOString();
      shade = "blue";
      if (delayed) await waitFor(() => expect(canvas.getByText(/Waiting for a faster connection/)).toBeVisible(), { timeout: 8000 });
      await userEvent.click(await canvas.findByRole("button", { name: "Dismiss" }, { timeout: 8000 }));
      await waitFor(() => expect(canvas.getByText("Order 10021 · Photo saved.")).toBeVisible(), { timeout: 8000 });
      await expect(uploads).toHaveLength(1);
      const [photo] = uploads;
      await expect(photo).toMatchObject({ method: "POST", type: "image/jpeg", show: sale.showId });
      await expect(photo.frameAge).toBeGreaterThanOrEqual(0);
      await expect(photo.frameAge).toBeLessThanOrEqual(1000);
      await expect(photo.red).toBeGreaterThan(190);
      await expect(photo.blue).toBeLessThan(50);
      if (delayed) {
        player.pause();
        await waitFor(() => expect(canvas.getByText(/Waiting for video frames/)).toBeVisible(), { timeout: 3000 });
      } else {
        await userEvent.click(canvas.getByRole("button", { name: "Stop sharing" }));
        await expect(stream.getTracks()[0].readyState).toBe("ended");
      }
    } finally {
      clearInterval(timer);
      stream.getTracks().forEach(track => track.stop());
      upload.mockRestore();
      picker.mockRestore();
      settings.mockRestore();
    }
  },
});

export const CaptureOrder: Story = { ...captureStory(false) };
export const DelayedCaptureOrder: Story = { ...captureStory(true) };
