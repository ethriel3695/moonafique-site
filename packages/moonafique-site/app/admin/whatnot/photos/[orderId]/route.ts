import { z } from "zod";
import { database } from "@/lib/grimmunity/db";
import { ClubError } from "@/lib/grimmunity/model";
import { sameOrigin, requireStaff } from "@/lib/grimmunity/http";
import { preparePhoto } from "@/lib/customs/photos";
import { readBytes } from "@/lib/request-bytes";
import { privateHeaders, analyticsFailure } from "@/lib/whatnot-analytics/http";
import { saveSalePhoto } from "@/lib/whatnot-analytics/sale-photos";

type Context = { params: Promise<{ orderId: string }> };
export async function GET(_: Request, { params }: Context) {
  try {
    await requireStaff();
    const { orderId } = await params;
    if (!/^\d{1,40}$/.test(orderId)) throw new ClubError("invalid_request", 400);
    const result = await database().query<{ pixels: Buffer }>("SELECT pixels FROM whatnot_private.sale_photos WHERE order_id=$1", [orderId]);
    if (!result.rowCount) return new Response(null, { status: 404, headers: privateHeaders });
    return new Response(new Uint8Array(result.rows[0].pixels), { headers: { ...privateHeaders, "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { return analyticsFailure(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    await requireStaff();
    sameOrigin(request);
    const { orderId } = await params;
    const show = z.uuid().safeParse(request.headers.get("x-whatnot-show"));
    const timestamp = z.iso.datetime().safeParse(request.headers.get("x-frame-time"));
    if (!/^\d{1,40}$/.test(orderId) || !show.success || !timestamp.success || request.headers.get("content-type") !== "image/jpeg")
      throw new ClubError("invalid_request", 400);
    const input = await readBytes(request, 512 * 1024);
    const photo = await preparePhoto(new File([new Uint8Array(input)], "sale.jpg", { type: "image/jpeg" }));
    await saveSalePhoto(database(), orderId, show.data.toLowerCase(), new Date(timestamp.data), photo.data);
    return new Response(null, { status: 204, headers: privateHeaders });
  } catch (error) { return analyticsFailure(error); }
}
