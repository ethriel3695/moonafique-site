import { after } from "next/server";
import { ZodError } from "zod";
import { database } from "@/lib/grimmunity/db";
import { ClubError } from "@/lib/grimmunity/model";
import { verifyOrderDelivery } from "@/lib/whatnot-analytics/live-webhook";
import { saveDelivery, enrichLiveOrder } from "@/lib/whatnot-analytics/live-store";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const event = await verifyOrderDelivery(request);
    if (event && await saveDelivery(database(), event)) {
      after(() => enrichLiveOrder(database()).catch(() => console.warn("Whatnot live item lookup deferred.")));
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    const status = error instanceof ClubError ? error.status : error instanceof SyntaxError || error instanceof ZodError ? 400 : 503;
    return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  }
}
