import Link from "next/link";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ShopSearch({ label, searchQuery, inputId }: {
  label: string;
  searchQuery: string;
  inputId?: string;
}) {
  const generatedId = useId();
  const id = inputId ?? generatedId;
  return (
    <form role="search" aria-label={label} action="/#shop" method="get" className="w-full max-w-xl">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="text-sm font-bold">
          {label}
        </label>
        {searchQuery && (
          <Link href="/#shop" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4">
            Clear search
          </Link>
        )}
      </div>
      <div className="mt-2 flex gap-2">
        <Input
          key={searchQuery}
          id={id}
          className="min-w-0 scroll-mt-28"
          type="search"
          name="search"
          defaultValue={searchQuery}
          enterKeyHint="search"
        />
        <Button type="submit">Search</Button>
      </div>
    </form>
  );
}
