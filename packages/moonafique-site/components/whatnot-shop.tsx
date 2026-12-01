import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { whatnotUrl } from "@/lib/site-content";
import type { FeaturedPiece } from "@/lib/whatnot-featured";

export function WhatnotShop({ pieces, searchQuery = "" }: {
  pieces: FeaturedPiece[] | null;
  searchQuery?: string;
}) {
  const terms = searchQuery.toLowerCase().trim().split(/\s+/);
  const matches = pieces?.filter(piece => terms.every(term => `${piece.title} ${piece.note}`.toLowerCase().includes(term)));
  return (
    <div>
      {searchQuery && <p className="mb-5">Featured pieces matching “{searchQuery}”.{" "}
        <Link className="font-semibold text-primary underline" href="/#shop">Clear search</Link>
      </p>}
      {matches?.length ? (
        <ul className="grid max-w-5xl gap-6 sm:grid-cols-2">
          {matches.map(piece => (
            <li key={piece.id} className="overflow-hidden rounded-2xl border bg-card">
              <a href={piece.href} className="group flex h-full flex-col focus-visible:outline-offset-[-4px]">
                {piece.image && <div className="relative aspect-[4/3] bg-surface">
                  <Image src={piece.image} alt="" fill sizes="(min-width: 1024px) 500px, (min-width: 640px) 44vw, 90vw" className="object-contain" />
                </div>}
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
      ) : <p className="text-muted-foreground" role="status">
        {pieces === null ? "Visit our Whatnot shop for the latest listings." : searchQuery ? "No featured pieces match this search." : "Our next featured pieces will appear here when available."}
      </p>}
      <a href={`${whatnotUrl}/shop`} className="mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline underline-offset-4">
        Browse the full Whatnot shop <ArrowUpRight className="size-4" aria-hidden="true" />
      </a>
    </div>
  );
}
