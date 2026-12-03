"use client";
import { Suspense, useId, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetTitle,
  SheetDescription,
  SheetContent,
  SheetClose,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Cart } from "@/components/cart";
import { Wordmark } from "@/components/wordmark";
import { Logo } from "@/components/logo";
import { siteNavigation } from "@/lib/site-content";
import { cn } from "@/lib/utils";

export function SiteHeader({ showCart = false }: { showCart?: boolean }) {
  const pathname = usePathname();
  const searchScope = showCart ? "Prints" : "Featured pieces";
  return (
    <header className="sticky top-0 z-20 border-b border-border/70 bg-background/95 backdrop-blur-xl">
      <div className="mx-auto flex min-h-20 max-w-screen-xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
        <div className="flex items-center gap-3">
          <Sidebar searchScope={searchScope} />
          <Link
            href="/"
            aria-label="Moonafique home"
            className="flex shrink-0 items-center gap-2"
          >
            <Logo className="size-11" />
            <Wordmark className="hidden text-2xl text-primary min-[360px]:inline-flex sm:text-3xl" />
          </Link>
        </div>
        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-1 xl:flex"
        >
          {siteNavigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? "page" : undefined}
              className={cn("rounded-full px-3 py-3 text-sm font-semibold hover:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary", pathname === item.href && "bg-secondary text-primary")}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <MobileSearch scope={searchScope} />
          <SearchBar scope={searchScope} className="hidden w-56 md:block" />
          {showCart && <Cart />}
        </div>
      </div>
    </header>
  );
}

function MobileSearch({ scope }: { scope: string }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const label = `Search ${scope.toLowerCase()}`;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" size="icon" variant="ghost" className="md:hidden" aria-label={label}>
          <Search aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="top"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
        }}
        className="space-y-4 px-5 py-6"
      >
        <SheetTitle ref={titleRef} tabIndex={-1} className="mr-10 w-fit rounded-sm text-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {label}
        </SheetTitle>
        <SearchBar scope={scope} />
      </SheetContent>
    </Sheet>
  );
}

type SearchBarProps = { scope: string; className?: string };

function SearchBar({ scope, className }: SearchBarProps) {
  return <Suspense fallback={<div aria-hidden="true" className={cn("h-11", className)} />}>
    <SearchBarInput scope={scope} className={className} />
  </Suspense>;
}
function SearchBarInput({ scope, className }: SearchBarProps) {
  const label = `Search ${scope.toLowerCase()}`;
  const id = useId();
  const searchParams = useSearchParams();
  return (
    <form
      role="search"
      aria-label="Site navigation"
      className={cn("relative", className)}
      method="GET"
      action="/#shop"
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Input
        key={searchParams.get("search") ?? ""}
        type="search"
        enterKeyHint="search"
        name="search"
        id={id}
        defaultValue={searchParams.get("search") ?? ""}
        placeholder={scope}
        className="h-11 w-full rounded-full pr-12"
      />
      <button type="submit" aria-label={label} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-full text-primary hover:bg-secondary">
        <Search className="size-4" aria-hidden="true" />
      </button>
    </form>
  );
}
function Sidebar({ searchScope }: { searchScope: string }) {
  const pathname = usePathname();
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="shrink-0 xl:hidden"
          aria-label="Open menu"
        >
          <Menu aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent
        side="left"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
        }}
        className="flex w-[min(90vw,380px)] flex-col gap-6 overflow-y-auto bg-background p-6 pt-14"
      >
        <SheetTitle ref={titleRef} tabIndex={-1} className="text-2xl">Explore Moonafique</SheetTitle>
        <SheetDescription className="sr-only">Browse our collections, live shows, and memberships, or search the shop.</SheetDescription>
        <SearchBar scope={searchScope} />
        <nav aria-label="Mobile navigation" className="grid gap-2">
          {siteNavigation.map((item) => (
            <SheetClose key={item.href} asChild>
              <Link
                href={item.href}
                aria-current={pathname === item.href ? "page" : undefined}
                className={cn("rounded-xl px-3 py-3 text-lg font-semibold hover:bg-secondary", pathname === item.href && "bg-secondary text-primary")}
              >
                {item.label}
              </Link>
            </SheetClose>
          ))}
          <SheetClose asChild>
            <Link
              href="/customs"
              className="rounded-xl px-3 py-3 font-semibold text-primary hover:bg-secondary"
            >
              Request a custom creation
            </Link>
          </SheetClose>
          <SheetClose asChild>
            <Link
              href="/#follow"
              className="rounded-xl px-3 py-3 font-semibold text-primary hover:bg-secondary"
            >
              Follow the work
            </Link>
          </SheetClose>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
