import { ArrowUpRight } from "lucide-react";
import { whatnotUrl } from "@/lib/site-content";
import type { FeaturedPiece } from "@/lib/whatnot-featured";
import { WhatnotListingPhoto } from "./whatnot-listing-photo";
import { ShopSearch } from "./shop-search";

export function WhatnotShop({ pieces, searchQuery = "", searchInputId }: {
  pieces: FeaturedPiece[] | null;
  searchQuery?: string;
  searchInputId?: string;
}) {
  const terms = searchQuery.toLowerCase().trim().split(/\s+/);
  const matches = pieces?.filter(piece => terms.every(term => `${piece.title} ${piece.note}`.toLowerCase().includes(term)));
  return (
    <div className="space-y-6">
      <ShopSearch label="Search featured pieces" searchQuery={searchQuery} inputId={searchInputId} />
      {searchQuery && !!matches?.length && (
        <p role="status" className="break-words text-sm text-muted-foreground">
          {matches.length} featured {matches.length === 1 ? "piece matches" : "pieces match"} “{searchQuery}”.
        </p>
      )}
      {matches?.length ? (
        <ul className="grid max-w-5xl gap-6 sm:grid-cols-2">
          {matches.map(piece => (
            <li key={piece.id} className="overflow-hidden rounded-2xl border bg-card">
              <a href={piece.href} className="group flex h-full flex-col focus-visible:outline-offset-[-4px]">
                <WhatnotListingPhoto key={piece.image} src={piece.image} />
                <div className="flex flex-1 flex-col items-start gap-4 p-6">
                  <h3 className="break-words text-2xl">{piece.title}</h3>
                  <p className="leading-7 text-muted-foreground">{piece.note}</p>
                  <span className="mt-auto inline-flex items-center gap-2 font-semibold text-primary group-hover:underline">
                    View on Whatnot <ArrowUpRight className="size-4" aria-hidden="true" />
                  </span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <div role="status" className="max-w-xl break-words rounded-2xl border border-border bg-surface p-5">
          <p className="font-semibold">
            {pieces === null
              ? "We couldn’t load our featured pieces."
              : pieces.length === 0
                ? "There are no featured pieces right now."
                : `No featured pieces match “${searchQuery}”.`}
          </p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {pieces?.length ? "Try a different search, or see all our listings on Whatnot." : "You can still browse our shop on Whatnot."}
          </p>
        </div>
      )}
      <a href={`${whatnotUrl}/shop`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline underline-offset-4">
        Browse the full Whatnot shop <ArrowUpRight className="size-4" aria-hidden="true" />
      </a>
    </div>
  );
}
