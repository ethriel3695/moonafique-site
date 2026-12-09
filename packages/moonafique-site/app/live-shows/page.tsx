import { LiveShowsPageView } from "@/components/live-shows-page";
import type { Metadata } from "next";
import { getLiveSchedule } from "@/lib/live-shows-server";
import { LiveShowsProvider } from "@/components/live-shows-provider";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Live Shows | Moonafique",
  description: "Find Moonafique’s next Whatnot show, explore Grimmension Dimension, and revisit our Print Wars creations. Collectible characters, original art, and conversation.",
  alternates: { canonical: "/live-shows" },
};

export default async function LiveShowsPage() {
  const schedule = await getLiveSchedule();
  const initialNow = new Date().toISOString();
  return <LiveShowsProvider initialSchedule={schedule}><LiveShowsPageView initialNow={initialNow} /></LiveShowsProvider>;
}
