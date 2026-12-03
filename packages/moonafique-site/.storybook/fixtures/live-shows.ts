import type { LiveShow } from "@/lib/live-shows";

export const fixedNow = new Date("2026-12-01T19:24:00Z");

export const posterShow: LiveShow = {
  id: "eb366582-c9c3-4d2b-9c46-c9a7f8ad3a37",
  href: "https://www.whatnot.com/live/eb366582-c9c3-4d2b-9c46-c9a7f8ad3a37",
  title: "Pop-Up-Palooza",
  description: "Open the show on Whatnot for the details and a reminder.",
  startsAt: "2026-12-02T19:24:00Z",
  status: "scheduled",
  series: "collectibles",
  thumbnailUrl: new URL("./pop-up-palooza.jpg", import.meta.url).href,
};

export const liveShowsFixture = {
  schedule: { shows: [posterShow], syncedAt: fixedNow.toISOString() },
  fixedNow,
};
