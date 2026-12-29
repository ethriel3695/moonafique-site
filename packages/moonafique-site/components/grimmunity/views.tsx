import Link from "next/link";
import {
  Moon,
  PackageCheck,
  CalendarDays,
  Sparkles,
  Palette,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  dateLabel,
  money,
  type Address,
  type Edition,
  type Program,
} from "@/lib/grimmunity/model";
import {
  clubSoldOut,
  membershipTiers,
  publicTierCopy,
  shippingLabel,
  tiersSchema,
  tierClub,
  type TierAvailability,
  type ClubId,
} from "@/lib/grimmunity/tiers";
import { collectionPages } from "@/lib/grimmunity/collections";
import { launchPlan } from "@/lib/grimmunity/launch-plan";
import type { AccountView, OrderView, PackingOrder } from "@/lib/grimmunity/queries";
import { ClubAction, ExistingMembershipNotice, JoinForm } from "./actions";
import { InterestForm } from "./interest-form";
import { GrimDesignShowcase } from "./design-showcase";
import { Grimmfest } from "./grimmfest";
import { membershipSignInUrl } from "@/lib/sign-in-return";
import { GrimGroupPhoto } from "./group-photo";
import { ShippingPanel } from "./shipping-panel";
import { BillingSummary } from "./billing-summary";
import { AvailabilityBadge, MembershipAvailability } from "./availability";
import { PreferencesForm } from "./preferences-form";
import { editionLabel, editionMonth } from "@/lib/grimmunity/presentation";

export function ClubShell({
  children,
  active,
}: {
  children: React.ReactNode;
  active?: ClubId | "communities";
}) {
  return (
    <div className="grimmunity mx-auto max-w-screen-xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <nav
        aria-label="Moonafique memberships"
        className="mb-9 flex flex-wrap gap-x-6 gap-y-3 text-sm font-bold"
      >
        {[
          { id: "communities", name: "Memberships", href: "/communities" },
          ...Object.entries(collectionPages).map(([id, page]) => ({
            id,
            ...page,
          })),
        ].map((page) => (
          <Link
            key={page.id}
            href={page.href}
            aria-current={active === page.id ? "page" : undefined}
            className={
              active === page.id
                ? "text-primary underline decoration-2 underline-offset-8"
                : "text-muted-foreground hover:text-primary"
            }
          >
            {page.name}
          </Link>
        ))}
        <Link href="/account/grimmunity">My memberships</Link>
        <Link href="/contact">Get help</Link>
      </nav>
      {children}
    </div>
  );
}
export function SandboxBanner({ fixture = false }: { fixture?: boolean }) {
  return (
    <div
      role="note"
      className="mb-6 rounded-2xl border border-amber-500/40 bg-amber-100 p-4 text-sm text-amber-950"
    >
      <strong>
        {fixture
          ? "Fixture preview. No real payment or membership."
          : "Stripe sandbox. Test payments only."}
      </strong>{" "}
      Shipping quotes and payments on this screen are for testing.
    </div>
  );
}
export function AddressBlock({ address }: { address: Address | null }) {
  if (!address) return <p>Delivery address needed.</p>;
  return (
    <address className="text-sm not-italic leading-6">
      {address.name}
      <br />
      {address.line1}
      {address.line2 && (
        <>
          <br />
          {address.line2}
        </>
      )}
      <br />
      {address.city}, {address.state} {address.postal_code}
      <br />
      {address.country}
    </address>
  );
}
export function Status({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex rounded-full border border-primary/15 bg-primary/10 px-3 py-1 text-xs font-bold capitalize text-primary">
      {children}
    </span>
  );
}
function OfferTerms({
  program,
  edition,
  club,
  firstMonth,
}: {
  program: Program;
  edition: Edition;
  club: ClubId;
  firstMonth?: string;
}) {
  return (
    <dl className="mb-6 space-y-4 text-sm leading-6">
      <div>
        <dt className="font-bold">Delivery & tax</dt>
        <dd>
          Shipping is shown before you join and added to each monthly payment.{" "}
          {program.tax_mode === "inclusive"
            ? "Applicable tax is included in the displayed total."
            : program.tax_mode === "exclusive"
              ? "Applicable sales tax is calculated at checkout and on each renewal."
              : "No additional sales tax is collected."}
        </dd>
      </div>
      <div>
        <dt className="font-bold">Your first edition</dt>
        <dd>
          {editionLabel(edition)}
        </dd>
      </div>
      {club === "grimm" && program.tiers.some(tier => publicTierCopy(tier).name !== tier.name) && (
        <div>
          <dt className="font-bold">A new name for your collection</dt>
          <dd>The Grimm Path was previously Grimm Starter; Grimmoire Collection was Grimm Keeper. Stripe may still show those earlier names. Your membership price and included pieces are the same.</dd>
        </div>
      )}
      <div>
        <dt className="font-bold">Billing</dt>
        <dd>
          {firstMonth
            ? "Save your card now. Membership starts on the 1st of next month. Shipping is billed on the 1st each month. Membership renews monthly or every six or twelve months. We’ll send an itemized email at least seven days before renewal payments. Cancel renewal in your account."
            : program.billing_policy === "notice_shipping_v1"
            ? "Choose monthly membership, six months paid upfront with 5% off, or twelve months paid upfront with 10% off. Deliveries still arrive monthly. Shipping is quoted monthly and shown with membership, tax, total, and payment date in an email delivered at least seven days before automatic renewal payment. Review and pay your first itemized invoice after saving your card. Cancel membership renewal in your account."
            : "Pay your monthly total today. Your membership renews on the same date each month until you cancel. Your account shows your next payment date."}
        </dd>
      </div>
      <div>
        <dt className="font-bold">When your collection ships</dt>
        <dd>
          {program.fulfillment_lead_days ? (
            <>
              Allow up to {program.fulfillment_lead_days} days after each
              successful payment for dispatch. Update your address before
              packing begins; contact us for changes after packing.
            </>
          ) : (
            <>
              {dateLabel(edition.dispatch_start)}–
              {dateLabel(new Date(edition.dispatch_end.getTime() - 1))}. Update
              your delivery address before {dateLabel(edition.address_cutoff)};
              later changes need staff help.
            </>
          )}
        </dd>
      </div>
      <div>
        <dt className="font-bold">Canceling your membership</dt>
        <dd>
          {program.cancellation_text} {program.recovery_text}
        </dd>
      </div>
    </dl>
  );
}
export function OfferView({
  program,
  edition,
  nextEdition,
  rolling = false,
  now = new Date(),
  fixture = false,
  interestEnabled = false,
  availability = {},
  availabilityEditionId = null,
  keeperReleases,
  firstMonth,
  club = "grimm",
  existingMembershipName,
  signedIn = false,
}: {
  program?: Program;
  edition?: Edition;
  nextEdition?: Edition;
  rolling?: boolean;
  now?: Date;
  fixture?: boolean;
  interestEnabled?: boolean;
  availability?: TierAvailability;
  availabilityEditionId?: string | null;
  firstMonth?: string;
  keeperReleases?: import("@/lib/grimmunity/keeper-releases").KeeperRelease[];
  club?: ClubId;
  existingMembershipName?: string;
  signedIn?: boolean;
}) {
  const current =
    !!program &&
    membershipTiers.every((t) =>
      program.tiers.some(
        (saved) => saved.id === t.id && saved.amount === t.amount,
      ),
    );
  const configured =
    current &&
    tiersSchema.safeParse(program.tiers).success &&
    (program.id === "sandbox" ||
      (!!program.approved_at &&
        program.tiers.every((t) => t.benefits_confirmed)));
  const displayedTiers = (current ? program!.tiers : membershipTiers)
    .map(publicTierCopy)
    .filter((tier) => tierClub(tier) === club);
  const open =
    configured &&
    !!program?.enabled &&
    !!edition &&
    (rolling ? edition.state !== "vaulted" && (firstMonth ? edition.month === firstMonth && now.getTime() < edition.period_open.getTime() - 31 * 60000 : now >= edition.period_open && now < edition.period_close) :
      edition.state === "open" && now >= edition.enrollment_open &&
      now.getTime() < edition.enrollment_close.getTime() - 31 * 60000) &&
    program.tiers.every(
      (t) =>
        (t.shipping !== null || t.shipping_mode === "shippo") &&
        (t.member_cap === undefined ||
          (edition.tier_allocations?.[t.id]?.capacity === t.member_cap &&
            edition.tier_allocations[t.id]!.retained_copies ===
              (t.retained_copies ?? 0))),
    );
  const soldOut = open && clubSoldOut(club, availability);
  const grimm = club === "grimm";
  const other = collectionPages[grimm ? "aceo" : "grimm"];
  const CollectionIcon = grimm ? Moon : Palette;
  const tierComparison = (
              <div className="grid gap-5 md:grid-cols-2">
                {displayedTiers.map((tier) => (
                  <article
                    key={tier.id}
                    className="rounded-3xl border bg-card p-7"
                  >
                    <div className="mb-4">
                      <AvailabilityBadge
                        tier={tier}
                        availability={availability}
                      />
                    </div>
                    <h3 className="text-2xl">{tier.name}</h3>
                    <p className="mt-3 text-sm leading-6">{tier.description}</p>
                    {firstMonth && tier.id === "grimm_keeper" && (
                      <p className="mt-3 text-sm font-semibold leading-6">
                        Add available past Grimms to your first box for $30 each.
                      </p>
                    )}
                    <p className="mt-6 text-3xl font-bold">
                      {money({ amount: tier.amount, currency: "usd" })}
                      <span className="text-sm font-normal"> / month</span>
                    </p>
                    <p className="mt-2 text-sm font-semibold text-primary">
                      {shippingLabel(tier, "usd")}
                    </p>
                    <ul className="mt-6 space-y-3 text-sm leading-6">
                      {tier.perks.map((perk) => (
                        <li key={perk} className="flex gap-3">
                          <span aria-hidden className="text-primary">
                            ✓
                          </span>
                          <span>{perk}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
  );
  return (
    <MembershipAvailability
      key={availabilityEditionId ?? "unconfigured"}
      initial={availability}
      club={club}
      editionId={availabilityEditionId}
      fixture={fixture}
    >
      <ClubShell active={club}>
        {program?.id === "sandbox" && <SandboxBanner fixture={fixture} />}
        {grimm && (
          <aside
            aria-label="Your subscription Grimm and Grimmfest"
            className="mb-8 flex items-start gap-4 rounded-3xl border border-primary/20 bg-primary/5 p-5 sm:p-6"
          >
            <Sparkles aria-hidden className="mt-1 size-6 shrink-0 text-primary" />
            <div>
              <p className="text-lg font-bold text-primary sm:text-xl">
                Already collect the Grimm of the Month?
              </p>
              <p className="mt-2 max-w-4xl text-sm leading-7 sm:text-base">
                We make a <strong>different Grimm for the membership</strong> each month. You can still find the Grimm of the Month at our Grimmfest shows on Whatnot.
              </p>
            </div>
          </aside>
        )}
        <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_.85fr] lg:gap-16">
          <div>
            <p className="mb-5 flex items-center gap-2 text-xs font-bold uppercase tracking-[.2em] text-primary">
              <CollectionIcon aria-hidden className="size-4" />{" "}
              {grimm ? "The Moonafique Grimmunity" : "ACEOs by Moonafique"}
            </p>
            <h1 className="max-w-2xl text-5xl leading-[1.08] sm:text-6xl">
              {grimm ? "Meet your" : "Art cards from"}
              <br />
              <span className="text-primary">
                {grimm
                  ? "next Grimm."
                  : "our family."}
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-muted-foreground">
              {grimm
                ? "We send you a new Grimm every month. The Grimm Path is for anyone who likes a surprise. If you love seeing the faces and outfits we paint, take a look at Grimmoire Collection."
                : "An ACEO is a little piece of art the size of a trading card, just 2.5 by 3.5 inches. Our family makes them in all kinds of ways, from charcoal drawings to photographs."}
            </p>
            {grimm && <nav aria-label="Explore Grimmunity" className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold text-primary">
              <a href="#membership-tiers" className="inline-flex min-h-11 items-center underline underline-offset-4">Monthly memberships</a>
              <a href="#grimmfest" className="inline-flex min-h-11 items-center underline underline-offset-4">Grimmfest live shows</a>
              <a href="#moonafique-houses" className="inline-flex min-h-11 items-center underline underline-offset-4">Moonafique houses</a>
              <a href="#grim-showcase" className="inline-flex min-h-11 items-center underline underline-offset-4">Past editions</a>
            </nav>}
            <div className="my-8 rounded-[2rem] border border-primary/20 bg-gradient-to-br from-accent/35 to-surface p-7 sm:p-9">
              <Sparkles aria-hidden className="mb-5 size-8 text-primary" />
              <h2 className="text-2xl">
                {grimm
                  ? "Two ways to collect Grimms."
                  : "What comes in the mail?"}
              </h2>
              <p className="mt-3 leading-7">
                {grimm
                  ? "For $15 a month, The Grimm Path includes a mystery Grimm with a gradient or two-toned jacket, accessories, and two different pets. Grimmoire Collection ($30 a month) includes a custom-painted Grimm unique to this subscription, coordinated accessories, and one custom-painted pet."
                  : "ACEO Prints is $10 a month. We send you PRINTS of original art by the Moonafique family. You’ll get two prints each month, each featuring a different piece of art. With ACEO Originals, you get one original piece from that month’s collection for $20."}
              </p>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                Shipping is extra. We’ll use your address to work out the cost before you pay.
              </p>
            </div>
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <PackageCheck
                  aria-hidden
                  className="mb-3 size-5 text-primary"
                />
                <h2 className="text-xl">
                  {grimm
                    ? "Which colors do you love?"
                    : "Where will yours go?"}
                </h2>
                <p className="mt-2 text-sm leading-6">
                  {grimm
                    ? "When you join The Grimm Path, tell us six colors you love and any you’d rather skip. We use those as a guide. Which Grimm you get is still a surprise."
                    : "They fit in trading card sleeves. You can keep yours in an album, pop one in a little frame, or give a print to a friend."}
                </p>
              </div>
              <div>
                <CalendarDays
                  aria-hidden
                  className="mb-3 size-5 text-primary"
                />
                <h2 className="text-xl">After you join</h2>
                <p className="mt-2 text-sm leading-6">
                  {firstMonth && !existingMembershipName && `Your first payment is on ${dateLabel(edition!.period_open)}. `}
                  You can check your payments, delivery details, and renewal settings in your account.
                </p>
              </div>
            </div>
          </div>
          <aside
            className="rounded-[2rem] border border-border bg-card p-6 shadow-soft sm:p-8"
            aria-label="Membership offer"
          >
            {grimm && <div className="mb-6"><GrimGroupPhoto sizes="(min-width: 1024px) 400px, 85vw" /></div>}
            <Status>
              {existingMembershipName
                ? "Membership on your account"
                : soldOut ? "Sold out" : open
                  ? "Enrollment open"
                  : rolling ? "Enrollment paused" : "Coming soon"}
            </Status>
            <h2 className="mt-5 text-3xl">
              {existingMembershipName
                ? "Your collection."
                : soldOut ? "All membership spots are taken." : open
                  ? "Choose your membership."
                  : "Signups are closed for now."}
            </h2>
            <p className="mt-5 leading-7">
              {existingMembershipName
                ? "View your current membership and manage your deliveries below."
                : grimm
                  ? "You can see what comes with each Grimm membership below."
                  : "You can compare the prints and originals memberships below."}
            </p>
            <p className="mt-4 text-sm leading-6">
              {grimm
                ? "We have a limited number of Grimmoire spots. When they fill up, you’ll see “Vaulted for now.” If you’re already a member, we’ll keep sending your Grimms."
                : "Prints and Originals each have a limited number of spots. You can see what’s open below."}
            </p>
            {existingMembershipName || open ? (
              <Button asChild className="mt-6 w-full">
                <a href="#membership-tiers">
                  {existingMembershipName
                    ? "View your membership"
                    : soldOut ? "View memberships" : "Choose your membership"}
                </a>
              </Button>
            ) : (
              <>
                <p className="mt-4 text-sm leading-6">
                  {rolling ? `We’ve paused new ${grimm ? "Grimm" : "ACEO"} memberships for now. You can sign up for updates below.` : nextEdition && program?.enabled
                    ? `Next planned opening: ${dateLabel(nextEdition.enrollment_open)} (America/Boise).`
                    : `First shipments are planned for ${launchPlan.firstShipmentLabel}. Join the interest list for launch news.`}
                </p>
                {interestEnabled ? (
                  <InterestForm />
                ) : (
                  <Button asChild className="mt-6 w-full">
                    <Link href="/#newsletter-email">
                      Get Moonafique updates
                    </Link>
                  </Button>
                )}
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  An interest signup does not reserve a membership or authorize
                  payment.
                </p>
              </>
            )}
          </aside>
        </div>
        {grimm && <Grimmfest initialNow={now.toISOString()} />}
        <section
          id="membership-tiers"
          aria-labelledby="tiers-heading"
          className="mt-12 scroll-mt-24 border-t border-border pt-8"
        >
          <h2 id="tiers-heading" className="text-3xl sm:text-4xl">
            {existingMembershipName
              ? "Your membership"
              : grimm
                ? "Choose your Grimm membership."
                : "Choose your ACEO membership."}
          </h2>
          {!existingMembershipName && (
            <p className="mb-7 mt-4 max-w-3xl leading-7 text-muted-foreground">
              Compare what’s included each month. Shipping is calculated for your
              delivery address and charged separately.
            </p>
          )}
          {existingMembershipName ? (
            <div className="mt-6">
              <ExistingMembershipNotice name={existingMembershipName} />
            </div>
          ) : soldOut ? (
            <>{tierComparison}<p className="mt-6">All spots are taken. Check back here for openings.</p></>
          ) : open && program && edition && !signedIn && !fixture ? (
            <>{tierComparison}<div className="mt-6 rounded-3xl border border-primary/20 bg-card p-6 sm:p-8">
              <h3 className="text-2xl">Start with a quick sign-in.</h3>
              <p className="mt-3 max-w-xl text-sm leading-7 text-muted-foreground">Sign in or create your account, then choose your membership, add your preferences, and calculate shipping. You’ll return here to continue.</p>
              <Button asChild className="mt-5"><Link href={membershipSignInUrl(grimm ? "/grimmunity" : "/aceos")}>Sign in to continue</Link></Button>
              <p className="mt-3 text-xs leading-6 text-muted-foreground">Signing in won’t start a membership or take a payment.</p>
            </div></>
          ) : open && program && edition ? (
            <JoinForm
              key={`${program.id}:${club}:${edition.id}`}
              firstMonth={firstMonth}
              keeperReleases={grimm ? keeperReleases : undefined}
              draftScope={`${program.id}:${club}:${edition.id}`}
              tiers={program.tiers.filter((tier) => tierClub(tier) === club)}
              availability={availability}
              currency={program.currency}
              taxAdded={program.tax_mode === "exclusive"}
              termsVersion={program.terms_version}
              countries={program.countries}
              sandbox={program.id === "sandbox"}
              fixture={fixture}
              managedBilling={program.billing_policy === "notice_shipping_v1"}
            >
              <OfferTerms firstMonth={firstMonth} club={club} program={program} edition={edition} />
            </JoinForm>
          ) : (
            <>
              <p className="mb-5 text-sm font-semibold">
                {rolling ? "You can still explore both memberships below." : "Paid enrollment is currently closed. Explore the memberships below and join the launch list for the opening announcement."}
              </p>
              {tierComparison}
            </>
          )}
        </section>
        <section
          className="mt-12 rounded-3xl border border-primary/15 bg-surface p-7 sm:p-9"
          aria-labelledby="delivery-heading"
        >
          <h2 id="delivery-heading" className="text-2xl">
            {grimm
              ? "How we ship your Grimm"
              : "How we ship your art"}
          </h2>
          <p className="mt-3 max-w-3xl leading-7 text-muted-foreground">
            {grimm
              ? "We box up your Grimm with its pet or pets and accessories."
              : "We send your prints or original art in a bubble mailer."}{" "}
            We calculate shipping for your U.S. address before checkout. You pay shipping for each monthly delivery. You’ll see shipping, any sales tax, and your total before you pay.
          </p>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground">
            If you join both collections, each membership has its own shipment
            and shipping charge.
          </p>
        </section>
        {grimm && <GrimDesignShowcase />}
        <section className="mt-12 flex flex-wrap items-center justify-between gap-5 border-t border-border pt-8">
          <div>
            <h2 className="text-2xl">
              {grimm
                ? "More of an art collector?"
                : "Collect characters too?"}
            </h2>
            <p className="mt-3 text-muted-foreground">
              {grimm
                ? "Explore monthly ACEO prints and original artwork."
                : "Meet the mystery and custom Grimms in Grimmunity."}
            </p>
          </div>
          <Button asChild variant="outline" className="rounded-full">
            <Link href={other.href}>
              Explore {other.name}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </Button>
        </section>
      </ClubShell>
    </MembershipAvailability>
  );
}
function orderStatus(o: OrderView) {
  return o.financial_state !== "paid"
    ? o.financial_state
    : o.review_reason
      ? "review required"
      : o.state === "ready"
        ? "ready to pack"
        : o.state.replaceAll("_", " ");
}
export function AccountContent({
  view,
  fixture = false,
}: {
  view: AccountView;
  fixture?: boolean;
}) {
  const members =
    view.memberships ?? (view.membership ? [view.membership] : []);
  if (members.length < 2)
    return <SingleAccountContent view={view} fixture={fixture} />;
  return (
    <div className="space-y-12">
      {members.map((m) => (
        <section key={m.id} className="border-b pb-10">
          <SingleAccountContent
            fixture={fixture}
            view={{
              membership: m,
              orders: view.orders.filter((o) => o.membership_id === m.id),
              exceptions: view.exceptions,
              billingCycles: view.billingCycles?.filter(
                (cycle) => cycle.membership_id === m.id,
              ),
              coverage: view.coverage?.filter(
                (period) => period.membership_id === m.id,
              ),
            }}
          />
        </section>
      ))}
    </div>
  );
}
function SingleAccountContent({
  view,
  fixture = false,
}: {
  view: AccountView;
  fixture?: boolean;
}) {
  const m = view.membership;
  return (
    <>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-6">
        <div>
          <p className="mb-3 text-sm font-bold uppercase tracking-widest text-primary">
            Your collection
          </p>
          <h1 className="text-4xl sm:text-5xl">
            {m ? publicTierCopy(m.tier_snapshot).name : "My memberships"}
          </h1>
        </div>
        {m && (
          <ClubAction
            endpoint="/api/grimmunity/portal"
            fields={{ membershipId: m.id }}
            disabled={fixture}
          >
            <p className="max-w-xs text-sm">
              Update payment or delivery details and view invoices.
              {!m.tier_snapshot.billing &&
                " You can also cancel future renewals."}
            </p>
          </ClubAction>
        )}
      </div>
      {m && publicTierCopy(m.tier_snapshot).name !== m.tier_snapshot.name && (
        <p className="mb-6 rounded-2xl border bg-surface p-5 text-sm leading-6">
          Formerly {m.tier_snapshot.name}. Your price, included pieces, and billing schedule stay the same. Older invoices may still use the previous name.
        </p>
      )}
      {m?.tier_snapshot.billing && (
        <p className="mb-8 rounded-2xl border bg-surface p-5 text-sm leading-6">
          Stripe may show “Your service is paused” because Moonafique schedules
          your invoices. Your membership status and upcoming payments are shown
          here.
        </p>
      )}
      {!m ? (
        <div className="rounded-3xl border bg-card p-8">
          <h2 className="text-2xl">Your collection starts here.</h2>
          <p className="my-4">You do not have a Moonafique membership yet.</p>
          <Button asChild>
            <Link href="/communities">Explore memberships</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-8 grid gap-5 md:grid-cols-3">
            <section className="rounded-3xl border bg-card p-6">
              <h2 className="mb-4 text-xl">{publicTierCopy(m.tier_snapshot).name}</h2>
              <Status>
                {m.cancel_at_period_end ? "Canceling at period end" : m.status}
              </Status>
              <p className="mt-4 text-sm leading-6">
                {m.status === "canceled"
                  ? "Future renewals have stopped. Your already-paid editions stay on this page."
                  : m.tier_snapshot.billing
                    ? "Your itemized billing schedule and paid membership term are shown below."
                    : m.period_end
                      ? `${m.cancel_at_period_end ? "Membership ends" : "Next monthly payment"}: ${dateLabel(m.period_end)}`
                      : "Checkout or payment confirmation is still pending."}
              </p>
            </section>
            <section className="rounded-3xl border bg-card p-6">
              <h2 className="mb-4 text-xl">Delivery details</h2>
              <AddressBlock address={m.address} />
              {!m.address_valid && (
                <p className="mt-3 font-bold text-red-800">
                  A complete address in the delivery region is needed.
                </p>
              )}
            </section>
            <section className="rounded-3xl border bg-primary/5 p-6">
              <h2 className="mb-4 text-xl">Already paid? Still yours.</h2>
              <p className="text-sm leading-6">
                Canceling stops future renewals. It does not remove a paid
                edition. After a packing address is locked, contact Moonafique
                for delivery changes.
              </p>
            </section>
          </div>
          <BillingSummary member={m} view={view} fixture={fixture} />
          {m.tier_snapshot.id === "grimm_starter" && !fixture && (
            <PreferencesForm id={m.id} preferences={m.preferences} />
          )}
          {view.exceptions.length > 0 && (
            <div
              role="status"
              className="mb-6 rounded-2xl border border-amber-400 bg-amber-50 p-5"
            >
              <h2 className="text-xl">Your membership needs attention</h2>
              <p className="mt-2">
                A payment or delivery detail needs review. Check billing &
                delivery, or contact Moonafique before making another payment.
              </p>
            </div>
          )}
          <h2 className="mb-5 text-3xl">Your paid editions</h2>
          {!view.orders.length && (
            <p className="rounded-2xl border p-6">
              No edition has been confirmed for fulfillment yet. Checkout
              completion alone does not confirm a paid edition.
            </p>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            {view.orders.map((o) => (
              <article key={o.id} className="rounded-3xl border bg-card p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="mb-2 text-sm text-muted-foreground">
                      {editionMonth(o.month)} subscriber edition · {publicTierCopy(o.tier_snapshot).name}
                    </p>
                    <h3 className="text-2xl">{editionLabel(o)}</h3>
                  </div>
                  <Status>{orderStatus(o)}</Status>
                </div>
                <p className="my-4 text-sm">
                  Paid {money({ amount: o.amount_paid, currency: o.currency })}{" "}
                  {o.ship_by ? (
                    `· Ships by ${dateLabel(o.ship_by)}`
                  ) : (
                    <>
                      · Dispatch {dateLabel(o.dispatch_start)}–
                      {dateLabel(new Date(o.dispatch_end.getTime() - 1))}
                    </>
                  )}
                </p>
                {!!o.tier_snapshot.keeper_extras?.length && (
                  <p className="my-3 font-bold">One-time Grimms in this box · {o.tier_snapshot.keeper_extras.map(editionMonth).join(", ")}</p>
                )}
                {o.tier_snapshot.perks.length > 0 && (
                  <p className="mb-4 text-sm">
                    Included perks: {o.tier_snapshot.perks.join("; ")}
                  </p>
                )}
                {o.address_snapshot && (
                  <>
                    <p className="mb-2 text-sm font-bold">
                      Packing address · locked {dateLabel(o.locked_at!)}
                    </p>
                    <AddressBlock address={o.address_snapshot} />
                  </>
                )}
                {o.tracking_number && (
                  <p className="mt-4 text-sm font-bold">
                    Tracking:{" "}
                    {o.tracking_url ? (
                      <a
                        className="underline"
                        href={o.tracking_url}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {o.tracking_number}
                      </a>
                    ) : (
                      o.tracking_number
                    )}
                  </p>
                )}
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
export function ShippingDesk({
  data, customs, fixture = false,
}: {
  data: Awaited<ReturnType<typeof import("@/lib/grimmunity/queries").shippingView>>;
  customs: boolean;
  fixture?: boolean;
}) {
  const { edition, editions, orders } = data;
  return (
    <>
      <p className="mb-3 text-sm font-bold uppercase tracking-widest text-primary">Moonafique staff</p>
      <h1 className="text-4xl sm:text-5xl">Packing and shipping</h1>
      {customs && <Link className="mt-4 inline-block text-sm font-bold underline" href="/admin/customs">Open custom request queue</Link>}
      <p className="mt-4 max-w-3xl leading-7">Lock each address before packing. Check the parcel weight and postage cost before buying a label. Mark a parcel dispatched once it ships.</p>
      <form className="my-7 flex flex-wrap items-end gap-3">
        <label className="text-sm font-bold">Edition
          <select name="month" defaultValue={edition?.month} className="mt-2 block rounded-xl border bg-card p-3">
            {editions.map(e => <option key={e.id} value={e.month}>{e.month} · {e.title}</option>)}
          </select>
        </label>
        <Button variant="outline" type="submit" disabled={fixture || !edition}>Show edition</Button>
        {edition && !fixture && <Button asChild variant="outline">
          <a href={`/api/grimmunity/packing?edition=${edition.id}`}>Export ready packing list</a>
        </Button>}
      </form>
      <StaffOrders orders={orders} fixture={fixture} />
    </>
  );
}

export function StaffOrders({
  orders,
  fixture = false,
}: {
  orders: (OrderView | PackingOrder)[];
  fixture?: boolean;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-2xl">Paid orders</h2>
      {!orders.length && (
        <p className="rounded-2xl border p-6">
          No paid fulfillment obligations for this edition.
        </p>
      )}
      {orders.map((o) => (
        <article
          key={o.id}
          className="grid gap-5 rounded-3xl border bg-card p-6 lg:grid-cols-[1fr_1fr_1fr]"
        >
          <div>
            <Status>{"invoice_id" in o ? orderStatus(o) : o.state === "ready" ? "ready to pack" : o.state}</Status>
            <p className="mt-3 text-sm font-bold">{"invoice_id" in o ? publicTierCopy(o.tier_snapshot).name : o.tier_snapshot.name}</p>
            {!!o.tier_snapshot.keeper_extras?.length && (
              <p className="my-3 font-bold">One-time Grimms in this box · {o.tier_snapshot.keeper_extras.map(editionMonth).join(", ")}</p>
            )}
            {o.tier_snapshot.perks.length > 0 && (
              <p className="mt-2 text-sm">
                Included perks: {o.tier_snapshot.perks.join("; ")}
              </p>
            )}
            {o.preferences && (
              <p className="mt-3 text-sm">
                <strong>Preferred colors:</strong>{" "}
                {o.preferences.preferred_colors.join(", ")}
                <br />
                <strong>Avoid:</strong>{" "}
                {o.preferences.avoided_colors.join(", ") || "None listed"}
              </p>
            )}
            {"invoice_id" in o ? <>
              <h3 className="mt-4 break-all font-sans text-base font-bold">{o.email}</h3>
              <p className="mt-2 break-all text-xs text-muted-foreground">Invoice {o.invoice_id}</p>
              <p className="mt-2 text-sm">{money({ amount: o.amount_paid, currency: o.currency })} paid · {o.title}</p>
            </> : <p className="mt-2 text-sm">{o.title}</p>}
          </div>
          <div>
            <p className="mb-2 text-sm font-bold">
              {o.locked_at
                ? "Locked packing address"
                : "Current delivery address"}
            </p>
            <AddressBlock address={o.address_snapshot ?? o.address} />
          </div>
          <div>
            {o.state === "paid" ? (
              <ClubAction
                endpoint="/api/grimmunity/admin"
                fields={{ action: "lock", id: o.id }}
                disabled={fixture}
              >
                <p className="text-sm">
                  {o.ship_by
                    ? `Ships by ${dateLabel(o.ship_by)}. Lock the address when packing begins.`
                    : `Lock after ${dateLabel(o.address_cutoff)}.`}{" "}
                  Payment and delivery will be checked again.
                </p>
              </ClubAction>
            ) : o.state === "ready" ? (
              <ShippingPanel
                id={o.id}
                label={o.shipping_label}
                fixture={fixture}
              />
            ) : (
              <p className="text-sm">
                {o.state === "shipped"
                  ? `Tracking: ${o.tracking_number}`
                  : o.state === "ready"
                    ? "Ready for tracking entry."
                    : "Resolve payment or delivery exceptions before packing."}
              </p>
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
