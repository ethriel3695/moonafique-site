import { Homepage } from "@/components/homepage";
import { ProductList } from "@/components/product-list";
import { getProducts } from "@/lib/products";
import { getLiveSchedule } from "@/lib/live-shows-server";
import { LiveShowsProvider } from "@/components/live-shows-provider";

import { WhatnotShop } from "@/components/whatnot-shop";
import { getFeaturedPieces } from "@/lib/whatnot-featured-server";
import { stripeStorefrontEnabled } from "@/lib/storefront-mode";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ search?: string | string[] }> }) {
  const params = await searchParams;
  const searchQuery = (typeof params.search === "string" ? params.search : "").trim();
  const [catalog, schedule] = await Promise.all([
    stripeStorefrontEnabled
      ? getProducts({ limit: 8, search: searchQuery }).then(products =>
          <ProductList key={searchQuery} initialList={products} searchQuery={searchQuery} searchInputId="shop-search" />)
      : getFeaturedPieces().then(pieces => <WhatnotShop pieces={pieces} searchQuery={searchQuery} searchInputId="shop-search" />),
    getLiveSchedule(),
  ]);
  const newsletterPaused = process.env.GRIM_MODE === "live" && (
    process.env.NEWSLETTER_SEND_EMAILS !== "approved" ||
    !process.env.RESEND_NEWSLETTER_SEGMENT_ID
  );
  return (
    <LiveShowsProvider initialSchedule={schedule}><Homepage
      catalog={catalog}
      stripeShop={stripeStorefrontEnabled}
      initialNow={new Date().toISOString()}
      newsletter={newsletterPaused ? (
        <p id="newsletter-email" className="text-sm">
          Newsletter signups are paused for now.
        </p>
      ) : undefined}
    /></LiveShowsProvider>
  );
}
