import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { featuredProducts, fetchFeaturedPieces } from "./whatnot-featured";
import { inventoryMaxAgeMs, inventoryRefreshSeconds } from "./grimmunity/showcase-inventory";
import { WhatnotInventoryError } from "./whatnot-inventory-api";

const token = process.env.WHATNOT_INVENTORY_API_TOKEN?.trim() ?? "";
const connection = createHash("sha256").update(token).digest("hex");
let retryAfter = 0;
const cachedPieces = unstable_cache(async () => {
  if (Date.now() < retryAfter) throw new WhatnotInventoryError("connection");
  try {
    const pieces = await fetchFeaturedPieces(token);
    return { pieces, syncedAt: Date.now() };
  } catch (error) {
    retryAfter = Date.now() + (error instanceof WhatnotInventoryError ? error.retryAfterMs : 60_000);
    throw error;
  }
}, ["whatnot-featured-v1", connection, JSON.stringify(featuredProducts)], { revalidate: inventoryRefreshSeconds });

export async function getFeaturedPieces() {
  if (!token) return null;
  try {
    const { pieces, syncedAt } = await cachedPieces();
    return Date.now() - syncedAt <= inventoryMaxAgeMs ? pieces : null;
  } catch {
    return null;
  }
}
