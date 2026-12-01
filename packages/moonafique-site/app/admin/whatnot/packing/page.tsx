import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/grimmunity/http";
import { database } from "@/lib/grimmunity/db";
import { readAnalytics } from "@/lib/whatnot-analytics/store";
import { showPhotoIds } from "@/lib/whatnot-analytics/sale-photos";
import { packingManifest, packingShows } from "@/lib/whatnot-analytics/packing";
import { StaffFrame } from "@/components/whatnot-analytics/staff-frame";
import { PackingView } from "@/components/whatnot-analytics/packing";
import "@/components/whatnot-analytics/packing.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Packing manifest | Moonafique staff", robots: { index: false, follow: false } };

export default async function PackingPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  try { await requireStaff(); } catch { notFound(); }
  let data;
  try { data = await readAnalytics(database()); }
  catch { return <StaffFrame><h1 className="text-4xl">Buyer bins</h1><p role="alert">The private report store is unavailable. Try again shortly.</p></StaffFrame>; }
  const shows = data.snapshot ? packingShows(data.snapshot) : [];
  const requested = (await searchParams).show;
  const selected = requested === undefined ? shows[0] : shows.find(show => show.id === requested);
  if (requested !== undefined && !selected) notFound();
  return <StaffFrame><PackingView shows={shows} manifest={data.snapshot && selected ? packingManifest(data.snapshot, selected, await showPhotoIds(database(), selected.id)) : null} /></StaffFrame>;
}
