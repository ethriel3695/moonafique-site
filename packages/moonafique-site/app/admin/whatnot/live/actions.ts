"use server";
import { after } from "next/server";
import { requireStaff } from "@/lib/grimmunity/http";
import { database } from "@/lib/grimmunity/db";
import { liveFeed, enrichLiveOrder } from "@/lib/whatnot-analytics/live-store";

export async function pollSales(cursor: number) {
  const serverStartedAt = Date.now();
  await requireStaff();
  if (!Number.isSafeInteger(cursor) || cursor < 0) throw Error("Invalid sale cursor.");
  const feed = await liveFeed(database(), cursor);
  if (feed.recent.some(sale => !sale.items)) {
    after(() => enrichLiveOrder(database()).catch(() => console.warn("Whatnot live item lookup deferred.")));
  }
  return { ...feed, serverStartedAt };
}
