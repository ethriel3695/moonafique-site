import Link from "next/link";
import { LockKeyhole } from "lucide-react";

export function StaffFrame({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
    <nav aria-label="Staff tools" className="mb-7 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
      <span className="inline-flex items-center gap-2 rounded-full bg-[#ebe4f2] px-3 py-1.5 text-xs font-bold text-primary"><LockKeyhole className="size-3.5" aria-hidden="true" />Staff workspace</span>
      <Link href="/admin/whatnot" prefetch={false} className="font-semibold text-primary underline underline-offset-4">Whatnot business</Link>
      <Link href="/admin/whatnot/live" prefetch={false} className="font-semibold text-primary hover:underline">Live sales</Link>
      <Link href="/admin/whatnot/packing" prefetch={false} className="font-semibold text-primary hover:underline">Buyer bins &amp; packing</Link>
      <Link href="/admin/whatnot/costs" prefetch={false} className="font-semibold text-primary hover:underline">Costs & time</Link>
      <Link href="/admin/grimmunity" prefetch={false} className="text-muted-foreground hover:underline">Membership fulfillment</Link>
      <Link href="/admin/customs" prefetch={false} className="text-muted-foreground hover:underline">Custom requests</Link>
    </nav>{children}
  </div>;
}
