import { describe, expect, it, vi } from "vitest";
import { featuredProducts, fetchFeaturedPieces } from "@/lib/whatnot-featured";

const [snowbunny, lyre, grimm] = featuredProducts;
const user = { username: "Moonafique" };
const listingId = "TGlzdGluZ05vZGU6MjM5ODE4MzIyMg==";
const product = {
  id: lyre.id, title: "The Devil’s Favorite Lyre",
  url: `https://www.whatnot.com/dashboard/inventory/${listingId}`,
  media: [{ url: "https://images.whatnot.com/lyre" }],
  external_id: "private reference",
};
const variants = (quantity: number) => ({
  data: [{ id: "v", product_id: lyre.id, inventory: { available_quantity: quantity } }], next_cursor: null,
});
const missing = () => new Response(null, { status: 404 });
function feed(...responses: unknown[]) {
  return vi.fn<typeof fetch>(async () => {
    const value = responses.shift();
    return value instanceof Response ? value : Response.json(value);
  });
}

describe("featured Whatnot pieces", () => {
  it("links an in-stock piece to its buyer listing and excludes private fields", async () => {
    const pieces = await fetchFeaturedPieces("token", feed(user, missing(), product, variants(1), missing()));
    expect(pieces).toEqual([{
      id: lyre.id, title: product.title, note: lyre.note, image: product.media[0].url,
      href: `https://www.whatnot.com/listing/${encodeURIComponent(listingId)}`,
    }]);
  });
  it("omits sold-out items and listings without a buyer destination", async () => {
    const unpublished = { ...product, id: grimm.id, url: null };
    expect(await fetchFeaturedPieces("token", feed(user, missing(), product, variants(0), unpublished))).toEqual([]);
  });
  it.each([1, 0])("uses the verified Snowbunny listing with %i available", async (quantity) => {
    const showProduct = { id: snowbunny.id, title: "Snowbunny Grimm and Pet", url: null, media: [] };
    const stock = { data: [{ id: "bunny", product_id: snowbunny.id, inventory: { available_quantity: quantity } }], next_cursor: null };
    const pieces = await fetchFeaturedPieces("token", feed(user, showProduct, stock, missing(), missing()));
    if (quantity === 0) {
      expect(pieces).toEqual([]);
    } else {
      expect(pieces).toHaveLength(1);
      expect(pieces[0]).toMatchObject({
        href: "https://www.whatnot.com/listing/TGlzdGluZ05vZGU6MjY2MzY1NzEwMw%3D%3D",
        image: expect.stringContaining("4afda836-80d3-4999-8efd-91cc0e7f532b"),
      });
    }
  });
  it("rejects inconsistent product IDs and keeps other sellers out", async () => {
    await expect(fetchFeaturedPieces("token", feed(user, { ...product, id: grimm.id }))).rejects.toMatchObject({ code: "response" });
    await expect(fetchFeaturedPieces("token", feed({ username: "different-seller" }))).rejects.toMatchObject({ code: "account" });
  });
});
