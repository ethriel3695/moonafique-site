import { publicOffer } from "@/lib/grimmunity/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const { availability, availabilityEditionId, unavailable } =
    await publicOffer(new URL(request.url).searchParams.get("club") === "aceo" ? "aceo" : "grimm");
  return Response.json(
    { availability, editionId: availabilityEditionId },
    {
      status: unavailable ? 503 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
