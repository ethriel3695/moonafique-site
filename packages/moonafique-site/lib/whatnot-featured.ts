import { z } from "zod";
import { openWhatnotInventory, WhatnotInventoryError } from "./whatnot-inventory-api";

// Only these selected pieces may appear, even if the seller catalog contains drafts.
type FeaturedProduct = {
  id: string;
  note: string;
  publicListing?: { listingId: string; title: string; image: string };
};

export const featuredProducts: readonly FeaturedProduct[] = [
  {
    id: "685750743",
    note: "We painted Snowbunny for our December 5 Grimmension Dimension, and a little pet bunny comes along. Open the listing in the Whatnot app to pre-bid.",
    // This show auction has inventory in the seller API, but its link and photo are only on the public listing.
    publicListing: {
      listingId: "TGlzdGluZ05vZGU6MjY2MzY1NzEwMw==",
      title: "Hand-painted Snowbunny Grimm and pet bunny",
      image: "https://images.whatnot.com/fit-in/3840x0/filters:format(webp)/listings%2F0-First-4afda836-80d3-4999-8efd-91cc0e7f532b.jpeg",
    },
  },
  { id: "627955073", note: "A hand-painted, strung instrument with a second finish that appears under black light." },
  { id: "672332244", note: "A custom-painted Grimm and her multicolored cat. To pre-bid on the web, open the scheduled show from the listing and find her in the show’s shop." },
];

export type FeaturedPiece = {
  id: string;
  title: string;
  note: string;
  image: string | null;
  href: string;
};

const productSchema = z.object({
  id: z.string(),
  title: z.string().trim().min(1),
  url: z.string().nullable(),
  media: z.array(z.object({ url: z.string() })).nullish(),
});

export async function fetchFeaturedPieces(token: string, fetcher: typeof fetch = fetch) {
  const inventory = await openWhatnotInventory(token, fetcher);
  const pieces: FeaturedPiece[] = [];
  for (const { id, note, publicListing } of featuredProducts) {
    let data: unknown;
    try {
      data = await inventory.read(`/products/${id}`);
    } catch (error) {
      if (error instanceof WhatnotInventoryError && error.code === "product") continue;
      throw error;
    }
    const result = productSchema.safeParse(data);
    if (!result.success || result.data.id !== id) throw new WhatnotInventoryError("response");
    const { title, url, media } = result.data;
    // The seller URL contains the buyer listing ID, which differs from the product ID.
    const listing = url?.match(/^https:\/\/www\.whatnot\.com\/dashboard\/inventory\/(TGlzdGluZ05vZGU6[A-Za-z0-9+/]+=*)$/);
    const listingId = url === null ? publicListing?.listingId : listing?.[1];
    if (!listingId || (publicListing && listingId !== publicListing.listingId)) continue;
    const quantity = await inventory.availableQuantity(id);
    if (quantity === null || quantity === 0) continue;
    pieces.push({
      id, title: publicListing?.title ?? title, note,
      image: media?.find(item => item.url.startsWith("https://images.whatnot.com/"))?.url ?? publicListing?.image ?? null,
      href: `https://www.whatnot.com/listing/${encodeURIComponent(listingId)}`,
    });
  }
  return pieces;
}
