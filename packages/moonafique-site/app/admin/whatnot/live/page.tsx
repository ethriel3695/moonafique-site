import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/grimmunity/http";
import { database } from "@/lib/grimmunity/db";
import { liveFeed } from "@/lib/whatnot-analytics/live-store";
import { signingKey } from "@/lib/whatnot-analytics/live-webhook";
import { StaffFrame } from "@/components/whatnot-analytics/staff-frame";
import { LiveSales } from "@/components/whatnot-analytics/live-sales";
import { pollSales } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live sales | Moonafique staff", robots: { index: false, follow: false } };
export default async function LiveSalesPage() {
  try { await requireStaff(); } catch { notFound(); }
  const initial = await liveFeed(database());
  return <StaffFrame><LiveSales initial={initial} configured={Boolean(signingKey())} poll={pollSales} /></StaffFrame>;
}
