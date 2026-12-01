"use client";

import Image from "next/image";
import { ImageIcon } from "lucide-react";
import { useState } from "react";

export function WhatnotListingPhoto({ src }: { src: string | null }) {
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");

  return (
    <div className="relative grid aspect-[4/3] shrink-0 place-items-center bg-surface">
      {status !== "loaded" && (
        <span className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
          <ImageIcon aria-hidden="true" className="size-8" strokeWidth={1.5} />
          {src && status === "loading" ? "Loading photo…" : "Photo unavailable"}
        </span>
      )}
      {src && (
        <Image
          src={src}
          alt=""
          fill
          sizes="(min-width: 1024px) 500px, (min-width: 640px) 44vw, 90vw"
          className={status === "failed" ? "invisible object-contain" : "object-contain"}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("failed")}
        />
      )}
    </div>
  );
}
