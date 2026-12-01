import Link from "next/link";
import { ArrowRight, Moon, Palette, PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { membershipTiers, tierClub } from "@/lib/grimmunity/tiers";
import { collectionPages } from "@/lib/grimmunity/collections";
import { money } from "@/lib/grimmunity/model";
import { ClubShell } from "./views";

export function CommunitiesView() {
  return (
    <ClubShell active="communities">
      <header className="max-w-3xl pb-10 sm:pb-14">
        <p className="mb-5 text-xs font-bold uppercase tracking-[.2em] text-primary">
          Moonafique memberships
        </p>
        <h1 className="text-5xl leading-[1.08] sm:text-6xl">
          What would you like
          <br />
          in the mail?
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
          Every month we pack up Grimms and little art cards to send to our members. If you’ve been eyeing the Grimms on our shows, start with Grimmunity. If you’re here for the art, take a look at our ACEOs.
        </p>
      </header>
      <div className="grid gap-7 lg:grid-cols-2">
        {(["grimm", "aceo"] as const).map((club) => {
          const grimm = club === "grimm";
          const { name, href } = collectionPages[club];
          const Icon = grimm ? Moon : Palette;
          return (
            <article
              key={club}
              className="flex flex-col overflow-hidden rounded-[2rem] border border-border bg-card shadow-soft"
            >
              <div
                className={`flex min-h-44 items-center justify-between gap-6 p-7 sm:p-9 ${grimm ? "bg-[#292035] text-[#f7eefc]" : "bg-[#f0e7db] text-[#4b344f]"}`}
              >
                <div>
                  <p className="text-xs font-bold uppercase tracking-[.18em]">
                    {grimm
                      ? "For the Grimm collectors"
                      : "For the art card collectors"}
                  </p>
                  <h2 className="mt-3 text-4xl sm:text-5xl">{name}</h2>
                </div>
                <Icon
                  aria-hidden
                  className="size-14 shrink-0 opacity-80 sm:size-16"
                  strokeWidth={1.2}
                />
              </div>
              <div className="flex flex-1 flex-col p-7 sm:p-9">
                <p className="max-w-md leading-7 text-muted-foreground">
                  {grimm
                    ? "With The Grimm Path, we surprise you with a Grimm in a gradient or two-toned jacket, accessories, and two different pets. Grimmoire Collection includes a custom-painted Grimm unique to this subscription and a custom-painted pet. These membership Grimms are separate from the Grimm of the Month."
                    : "We make art on cards the size of a trading card (2.5 by 3.5 inches). With ACEO Prints, you get two different PRINTS of original art by the Moonafique family each month. Choose ACEO Originals for one original each month."}
                </p>
                <dl className="my-7 divide-y divide-border border-y border-border">
                  {membershipTiers
                    .filter((tier) => tierClub(tier) === club)
                    .map((tier) => (
                      <div
                        key={tier.id}
                        className="flex flex-wrap items-baseline justify-between gap-2 py-4"
                      >
                        <dt className="font-bold">{tier.name}</dt>
                        <dd>
                          <span className="text-2xl font-bold">
                            {money({ amount: tier.amount, currency: "usd" })}
                          </span>
                          <span className="text-sm text-muted-foreground">
                            {" "}
                            / month + shipping
                          </span>
                        </dd>
                      </div>
                    ))}
                </dl>
                <Button
                  asChild
                  className="mt-auto h-auto min-h-12 w-full whitespace-normal rounded-full py-3"
                >
                  <Link href={href}>
                    Explore {name} <ArrowRight aria-hidden className="size-4" />
                  </Link>
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      <section
        className="mt-10 flex flex-col gap-4 rounded-3xl border border-primary/15 bg-surface p-7 sm:flex-row sm:p-9"
        aria-labelledby="collect-together"
      >
        <PackageCheck aria-hidden className="size-6 shrink-0 text-primary" />
        <div>
          <h2 id="collect-together" className="text-2xl">
            Want to collect both?
          </h2>
          <p className="mt-3 max-w-3xl leading-7 text-muted-foreground">
            You can have one Grimm membership and one ACEO membership. We send them in separate packages. Each has its own billing schedule and shipping charge, and you can manage both in your account.
          </p>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Choose monthly billing or pay for six or twelve months upfront.
            You pay shipping for each monthly delivery, even when you prepay for the membership.
          </p>
        </div>
      </section>
    </ClubShell>
  );
}
