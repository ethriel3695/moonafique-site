"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Moon } from "lucide-react";
import type { KeeperRelease } from "@/lib/grimmunity/keeper-releases";
import { editionMonth } from "@/lib/grimmunity/presentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extraPrice, firstOfMonth } from "@/lib/grimmunity/calendar";
import { dateLabel, money, type Address } from "@/lib/grimmunity/model";
import { membershipPage } from "@/lib/grimmunity/collections";
import { membershipSignInUrl } from "@/lib/sign-in-return";
import { blankSignupFields, saveSignupDraft, takeSignupDraft, type SignupFields } from "@/lib/grimmunity/signup-draft";
import {
  monthlyAmount,
  publicTierCopy,
  shippingLabel,
  tierLabels,
  type Tier,
  type TierAvailability,
  type TierId,
} from "@/lib/grimmunity/tiers";
import { useRouter } from "next/navigation";
import { AvailabilityBadge, useMembershipAvailability } from "./availability";
import {
  membershipBilling,
  type BillingMonths,
} from "@/lib/grimmunity/billing-options";

export function ClubAction({
  endpoint,
  children,
  fields = {},
  disabled = false,
  submitLabel,
}: {
  endpoint: string;
  children: React.ReactNode;
  fields?: Record<string, unknown>;
  disabled?: boolean;
  submitLabel?: string;
}) {
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || disabled) return;
        setPending(true);
        setError("");
        const data = new FormData(event.currentTarget);
        const body = { ...fields, ...Object.fromEntries(data.entries()) };
        try {
          const response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const result = await response.json();
          if (!response.ok)
            throw new Error(result.error ?? "Please try again.");
          if (result.url) window.location.assign(result.url);
          else router.refresh();
        } catch (error) {
          setError(
            error instanceof Error ? error.message : "Please try again.",
          );
        } finally {
          setPending(false);
        }
      }}
      className="space-y-3"
    >
      {children}
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-800">
          {error}
        </p>
      )}
      <Button disabled={pending || disabled} type="submit">
        {pending
          ? "Working…"
          : (submitLabel ??
            (fields.action === "unlock"
              ? "Unlock address for correction"
              : fields.action === "reconsider"
                ? "Re-evaluate paid invoice"
                : fields.action === "lock"
                  ? "Lock for packing"
                  : fields.action === "ship"
                    ? "Save tracking"
                    : fields.action === "resolve"
                      ? "Save review note"
                      : fields.action === "release"
                        ? "Recheck and release hold"
                        : fields.action === "state"
                          ? "Update edition status"
                          : fields.action === "edition"
                            ? "Save edition"
                            : "Open billing & delivery"))}
      </Button>
    </form>
  );
}
export type JoinFormFixtureState = {
  extras?: string[];
  billingMonths?: BillingMonths;
  tierId?: TierId;
  quote?: {
    id: string;
    rate: { amount: number; carrier: string; service: string };
    monthlyTotal: number;
  };
  quoting?: boolean;
  error?: string;
  preferredColors?: string[];
  avoidedColors?: string;
  address?: Address;
};

export function ExistingMembershipNotice({ name }: { name?: string }) {
  return (
    <div
      role="status"
      className="space-y-4 rounded-3xl border border-primary/20 bg-accent/20 p-6"
    >
      <p className="font-semibold">
        {name
          ? `${name} is already on your account.`
          : "You already have a membership in this collection."}
      </p>
      <p className="text-sm leading-6">
        Review your billing and deliveries in My memberships. If you’d like an
        extra copy, <Link className="underline" href="/contact">ask us about availability</Link>.
      </p>
      <Button asChild>
        <Link href="/account/grimmunity">Manage my membership</Link>
      </Button>
    </div>
  );
}

export function JoinForm({
  termsVersion,
  countries,
  sandbox = false,
  tiers,
  currency,
  taxAdded = false,
  fixture = false,
  children,
  availability: initialAvailability = {},
  fixtureState,
  managedBilling = false,
  draftScope,
  keeperReleases = [],
  firstMonth,
}: {
  children?: React.ReactNode;
  tiers: Tier[];
  currency: string;
  taxAdded?: boolean;
  fixture?: boolean;
  termsVersion: string;
  countries: string[];
  sandbox?: boolean;
  availability?: TierAvailability;
  /** Presentation data is used only when fixture=true. Never authorizes checkout. */
  fixtureState?: JoinFormFixtureState;
  managedBilling?: boolean;
  draftScope?: string;
  keeperReleases?: KeeperRelease[];
  firstMonth?: string;
}) {
  const availability = useMembershipAvailability(initialAvailability);
  const displayedTiers = tiers.map(publicTierCopy);
  const example = fixture ? fixtureState : undefined;
  const [selected, setSelected] = useState(
    example?.tierId && tiers.some((t) => t.id === example.tierId)
      ? example.tierId
      : (tiers.find((t) => !availability[t.id]?.full)?.id ?? tiers[0].id),
  );
  const [chosen, setChosen] = useState<string[]>(example?.extras ?? []);
  const premium = !!firstMonth && selected === "grimm_keeper";
  const extras = premium ? chosen : [];
  const past = keeperReleases.slice(1);
  const missingRelease = extras.some(month => !past.some(r => r.month === month));
  const extraTotal = extras.length * extraPrice;
  const firstDate = firstMonth && dateLabel(firstOfMonth(firstMonth));
  const formRef = useRef<HTMLFormElement>(null);
  const [quote, setQuote] = useState<{
    id: string;
    rate: { amount: number; carrier: string; service: string };
    monthlyTotal: number;
  } | null>(example?.quote ?? null);
  const [quoting, setQuoting] = useState(example?.quoting ?? false);
  const [consent, setConsent] = useState(false);
  const tier = displayedTiers.find((t) => t.id === selected)!;
  const [billingMonths, setBillingMonths] = useState<BillingMonths>(
    example?.billingMonths ?? 1,
  );
  const billing = membershipBilling(tier.amount, billingMonths);
  const full =
    !!availability[tier.id]?.full || availability[tier.id]?.remaining === 0;
  const dynamicShipping = tier.shipping_mode === "shippo";
  const total = dynamicShipping
    ? quote
      ? managedBilling
        ? billing.amount + extraTotal + quote.rate.amount
        : quote.monthlyTotal
      : null
    : monthlyAmount(tier);
  const shippingPending = total === null;
  const key = useRef<string | undefined>(undefined);
  const [pending, setPending] = useState(false),
    [error, setError] = useState(example?.error ?? "");
  const [alreadyMember, setAlreadyMember] = useState(false);
  const [fields, setFields] = useState<SignupFields>(() => ({
    ...blankSignupFields,
    country: countries[0] ?? "US",
    ...example?.address,
    ...Object.fromEntries((example?.preferredColors ?? []).map((color, index) => [`color_${index}`, color])),
    avoided_colors: example?.avoidedColors ?? "",
  }));
  const [restored, setRestored] = useState(false);
  const [signInElsewhere, setSignInElsewhere] = useState(false);
  const restorationChecked = useRef(false);
  useEffect(() => {
    if (fixture || restorationChecked.current) return;
    restorationChecked.current = true;
    if (draftScope) {
      try {
        const draft = takeSignupDraft(window.sessionStorage, draftScope, tiers.map(t => t.id), countries);
        if (draft) {
          // One-time hydration from browser-only storage after returning from authentication.
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setSelected(draft.tierId);
          setBillingMonths(managedBilling ? draft.billingMonths : 1);
          if (draft.tierId === "grimm_keeper" && draft.extras) setChosen(draft.extras);
          setFields(draft.fields);
          setRestored(true);
        }
      } catch { /* Storage can be unavailable in privacy-restricted browsers. */ }
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get("resume") === "membership") {
      url.searchParams.delete("resume");
      url.hash = "membership-tiers";
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      window.requestAnimationFrame(() => document.getElementById("membership-tiers")?.scrollIntoView({ block: "start" }));
    }
  }, [fixture, draftScope, tiers, countries, managedBilling]);

  function signInAndResume() {
    let saved = false;
    try {
      saved = !!draftScope && saveSignupDraft(window.sessionStorage, { scope: draftScope, tierId: tier.id, extras, billingMonths, fields });
    } catch { /* Keep this form open if the browser cannot preserve it. */ }
    if (!saved) {
      setSignInElsewhere(true);
      setError("Your session expired. Sign in in a new tab, then return here and try again. Keep this tab open to retain your details.");
      return;
    }
    window.location.assign(membershipSignInUrl(membershipPage(tier)));
  }
  if (alreadyMember) return <ExistingMembershipNotice />;
  return (
    <form
      ref={formRef}
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (pending || fixture || shippingPending || full || missingRelease) return;
        setPending(true);
        setError("");
        key.current ??= crypto.randomUUID();
        const form = new FormData(event.currentTarget);
        try {
          const response = await fetch("/api/grimmunity/checkout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              requestKey: key.current,
              ...(firstMonth ? { firstMonth, extras } : {}),
              tierId: tier.id,
              ...(managedBilling ? { billingMonths } : {}),
              ...(dynamicShipping && quote
                ? { shippingQuoteId: quote.id }
                : {}),
              ...(tier.id === "grimm_starter"
                ? {
                    preferences: {
                      preferred_colors: Array.from({ length: 6 }, (_, n) =>
                        String(form.get(`color_${n}`) ?? "").trim(),
                      ),
                      avoided_colors: String(form.get("avoided_colors") ?? "")
                        .split(",")
                        .map((c) => c.trim())
                        .filter(Boolean),
                    },
                  }
                : {}),
              termsVersion,
              country: form.get("country"),
              consent: form.get("consent") === "on",
            }),
          });
          const result = await response.json();
          if (response.status === 401) {
            signInAndResume();
            return;
          }
          if (!response.ok && result.code === "already_member") {
            setAlreadyMember(true);
            return;
          }
          if (!response.ok) throw new Error(result.error);
          window.location.assign(result.url);
        } catch (error) {
          setError(
            error instanceof Error
              ? error.message
              : "Unable to open checkout. Please try again.",
          );
        } finally {
          setPending(false);
        }
      }}
    >
      {restored && <p role="status" className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6">Your membership choices and delivery details have been restored. Calculate shipping again, then review and agree to the total.</p>}
      <fieldset disabled={pending || quoting} className="mb-8 min-w-0">
        <legend className="mb-4 text-sm font-bold">
          {tiers.length === 1
            ? "Your monthly membership"
            : "Choose your membership"}
        </legend>
        <div
          className={`grid gap-4 ${tiers.length === 1 ? "max-w-3xl" : "md:grid-cols-2"}`}
        >
          {displayedTiers.map((t) => (
            <label
              key={t.id}
              className={`flex cursor-pointer flex-col rounded-3xl border-2 p-6 ${selected === t.id ? "border-primary bg-primary/5" : "border-border bg-card"}`}
            >
              <span className="mb-4 flex items-center justify-between text-xs font-bold uppercase tracking-widest text-primary">
                {tiers.length === 1 ? "Monthly membership" : tierLabels[t.id]}
                <input
                  type="radio"
                  aria-label={t.name}
                  name="tier"
                  value={t.id}
                  checked={selected === t.id}
                  disabled={availability[t.id]?.full}
                  onChange={() => {
                    setSelected(t.id);
                    setQuote(null);
                    setConsent(false);
                    key.current = undefined;
                    setError("");
                  }}
                  className="size-5 accent-primary"
                />
              </span>
              <span className="text-2xl font-bold">{t.name}</span>
              <span className="mt-3">
                <AvailabilityBadge tier={t} availability={availability} />
              </span>
              <span className="mt-3 text-sm leading-6">{t.description}</span>
              <span className="my-5 text-3xl font-bold">
                {money({ amount: t.amount, currency })}
                <span className="text-sm font-normal"> / month</span>
              </span>
              <span className="text-sm font-semibold text-primary">
                {shippingLabel(t, currency)}
              </span>
              {t.perks.map((perk) => (
                <span key={perk} className="mt-3 text-sm leading-6">
                  {perk}
                </span>
              ))}
              {!t.benefits_confirmed && (
                <span className="mt-4 text-xs leading-5 text-muted-foreground">
                  {t.id === "entry"
                    ? "Base membership for review."
                    : "Additional perks are still being decided."}{" "}
                  Test price only.
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      {firstMonth && !full && (
        <div className="rounded-3xl border bg-card p-5 sm:p-6">
          <p className="text-lg font-bold">Your first delivery · {editionMonth(firstMonth)}</p>
          <p className="mt-1 text-sm leading-6">Save your card today. Your first payment is on {firstDate}. We’ll send that month’s release after payment.</p>
          {premium && (past.length > 0 || missingRelease) && (
            <fieldset disabled={pending || quoting} className="mt-5 min-w-0 border-t pt-3">
              <legend className="pr-3 font-bold">Add past Grimms · optional</legend>
              <p className="mb-4 text-sm leading-6">
                Each extra Grimm is $30 once. We’ll pack your picks with your first Grimm and calculate one shipping price for the box.
              </p>
              {missingRelease && (
                <p role="alert" className="mb-3 font-semibold text-red-800">
                  A saved Grimm is no longer available.{" "}
                  <button type="button" className="underline" onClick={() => {
                    setChosen(extras.filter(month => past.some(r => r.month === month)));
                    setQuote(null);
                    setConsent(false);
                    key.current = undefined;
                  }}>Remove unavailable picks</button>
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {past.map(({ month, image }) => (
                  <label key={month} className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 ${extras.includes(month) ? "border-primary bg-primary/5" : "border-border"}`}>
                    {image ? (
                      <Image src={image} width={80} height={80} alt={`${editionMonth(month)} Grimmoire Grimm`} className="size-20 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <span className="grid size-20 shrink-0 place-items-center rounded-xl bg-accent/30 text-primary">
                        <Moon aria-hidden className="size-7" />
                      </span>
                    )}
                    <span className="flex-1">
                      <span className="block font-bold">{editionMonth(month)}</span>
                      <span className="text-sm font-semibold text-primary">+$30 once</span>
                    </span>
                    <input type="checkbox" aria-label={`Add ${editionMonth(month)} Grimm for $30`}
                      checked={extras.includes(month)}
                      onChange={event => {
                        setChosen(event.target.checked ? [...extras, month] : extras.filter(value => value !== month));
                        setQuote(null);
                        setConsent(false);
                        setError("");
                        key.current = undefined;
                      }}
                      className="size-5 shrink-0 accent-primary"
                    />
                  </label>
                ))}
              </div>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                We keep each design a surprise for two months before sharing photos.
              </p>
              <p role="status" className="mt-3 font-bold">
                One-time extras · {money({ amount: extraTotal, currency })}
              </p>
            </fieldset>
          )}
        </div>
      )}
      {managedBilling && (
        <fieldset disabled={pending || quoting} className="rounded-3xl border bg-card p-6">
          <legend className="px-2 text-lg font-bold">
            Choose your billing rhythm
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {([1, 6, 12] as const).map((months) => {
              const option = membershipBilling(tier.amount, months);
              return (
                <label
                  key={months}
                  className={`cursor-pointer rounded-2xl border-2 p-4 ${billingMonths === months ? "border-primary bg-primary/5" : "border-border"}`}
                >
                  <input
                    type="radio"
                    name="billingMonths"
                    value={months}
                    checked={billingMonths === months}
                    onChange={() => {
                      setBillingMonths(months);
                      setConsent(false);
                      key.current = undefined;
                    }}
                    className="mr-2 accent-primary"
                  />
                  <span className="font-bold">
                    {months === 1 ? "Monthly" : `${months} months`}
                  </span>
                  <span className="mt-3 block text-xl font-bold">
                    {money({ amount: option.amount, currency })}
                  </span>
                  <span className="mt-2 block text-sm">
                    {months === 1
                      ? "Membership billed monthly"
                      : `Paid upfront · save ${option.discount}%`}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="mt-4 text-sm leading-6">
            A new delivery every month. Shipping is additional and billed
            monthly, including during prepaid membership. The discount applies
            to membership only.
          </p>
        </fieldset>
      )}
      {tier.id === "grimm_starter" && (
        <fieldset disabled={pending || quoting} className="rounded-3xl border bg-card p-6">
          <legend className="px-2 text-lg font-bold">
            Make the mystery a little more you
          </legend>
          <p className="mb-4 text-sm leading-6">
            Pick six colors you love and tell us any you’d rather skip. We’ll
            take it from there. The monthly design is part of the surprise.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {Array.from({ length: 6 }, (_, n) => (
              <label key={n} className="text-sm font-semibold">
                Preferred color {n + 1}
                <Input
                  name={`color_${n}`}
                  required
                  maxLength={40}
                  list="grimm-colors"
                  value={fields[`color_${n}` as keyof SignupFields]}
                  onChange={(event) => setFields(previous => ({ ...previous, [`color_${n}`]: event.target.value }))}
                />
              </label>
            ))}
          </div>
          <datalist id="grimm-colors">
            {[
              "Red",
              "Orange",
              "Yellow",
              "Green",
              "Blue",
              "Purple",
              "Pink",
              "Black",
              "White",
              "Gray",
              "Teal",
              "Brown",
            ].map((color) => (
              <option key={color} value={color} />
            ))}
          </datalist>
          <label className="mt-4 block text-sm font-semibold">
            Colors to avoid (optional, separated by commas)
            <Input
              name="avoided_colors"
              maxLength={800}
              value={fields.avoided_colors}
              onChange={(event) => setFields(previous => ({ ...previous, avoided_colors: event.target.value }))}
            />
          </label>
        </fieldset>
      )}
      {dynamicShipping && (
        <fieldset
          disabled={pending || quoting}
          className="rounded-3xl border bg-card p-6"
          onChange={() => {
            setQuote(null);
            setConsent(false);
            key.current = undefined;
          }}
        >
          <legend className="px-2 text-lg font-bold">
            Delivery address & shipping
          </legend>
          <p className="mb-4 text-sm leading-6">
            Shipping is quoted through Shippo for your address. The shipping{" "}
            {managedBilling
              ? "price is recalculated each month. We’ll email your itemized total at least seven days before each renewal payment. Address changes hold payment for a fresh review."
              : "amount you accept renews monthly with this subscription. Address changes may need a new shipping review."}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ["name", "Full name"],
              ["line1", "Street address"],
              ["line2", "Apartment or suite (optional)"],
              ["city", "City"],
              ["state", "State (two letters)"],
              ["postal_code", "ZIP code"],
            ].map(([name, label]) => (
              <label key={name} className="text-sm font-semibold">
                {label}
                <Input
                  name={name}
                  required={name !== "line2"}
                  maxLength={name === "state" ? 2 : 150}
                  value={fields[name as keyof SignupFields]}
                  onChange={(event) => setFields(previous => ({ ...previous, [name]: event.target.value }))}
                  autoComplete={
                    ({ name: "name", line1: "address-line1", line2: "address-line2", city: "address-level2", state: "address-level1", postal_code: "postal-code" } as Record<string, string>)[name]
                  }
                />
              </label>
            ))}
          </div>
          <p className="my-3 text-xs">
            U.S. delivery. Each subscription has its own shipment and shipping
            charge.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={pending || quoting || fixture || full || missingRelease}
            onClick={async () => {
              if (!formRef.current) return;
              setQuoting(true);
              setError("");
              setQuote(null);
              setConsent(false);
              key.current = undefined;
              const form = new FormData(formRef.current);
              try {
                const response = await fetch("/api/grimmunity/shipping-quote", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    tierId: tier.id,
                    ...(premium ? { extras } : {}),
                    address: Object.fromEntries(
                      ["name", "line1", "line2", "city", "state", "postal_code"]
                        .map((name) => [
                          name,
                          String(form.get(name) ?? "").trim(),
                        ])
                        .concat([["country", "US"]]),
                    ),
                  }),
                });
                const result = await response.json();
                if (response.status === 401) {
                  signInAndResume();
                  return;
                }
                if (!response.ok) throw new Error(result.error);
                setQuote(result);
              } catch (error) {
                setError(
                  error instanceof Error
                    ? error.message
                    : "Unable to calculate shipping.",
                );
              } finally {
                setQuoting(false);
              }
            }}
          >
            {quoting
              ? "Getting shipping quote…"
              : quote
                ? "Refresh shipping quote"
                : "Calculate shipping"}
          </Button>
          {quote && (
            <p className="mt-4 font-semibold" role="status">
              {money({ amount: quote.rate.amount, currency })}{" "}
              {managedBilling
                ? "first month’s shipping. First invoice subtotal:"
                : "shipping each month. Monthly subtotal:"}{" "}
              {money({ amount: total!, currency })}
              {taxAdded ? " plus applicable sales tax" : ""}.
            </p>
          )}
        </fieldset>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {children && (
          <div className="rounded-3xl border bg-card p-6">{children}</div>
        )}
        <div className="min-w-0 space-y-4 rounded-3xl border bg-card p-6">
          <p aria-live="polite" className="font-bold">
            {tier.name} ·{" "}
            {money({
              amount: managedBilling ? billing.amount : tier.amount,
              currency,
            })}{" "}
            /{" "}
            {managedBilling && billingMonths !== 1
              ? `${billingMonths} months`
              : "month"}
            {tier.shipping !== undefined && " + shipping"}
          </p>
          {firstMonth && !full && (
            <div aria-live="polite" className="text-sm">
              <p className="font-semibold">First payment · {firstDate}</p>
              {extras.length > 0 && <p>One-time Grimms · {extras.map(editionMonth).join(", ")} · {money({ amount: extraTotal, currency })}</p>}
              <p className="mt-1">Due today · $0.00</p>
            </div>
          )}
          <p className="text-sm">
            {quote
              ? `${money({ amount: quote.rate.amount, currency })} ${managedBilling ? "first month’s shipping" : "shipping per month"} · ${quote.rate.carrier} ${quote.rate.service}`
              : shippingLabel(tier, currency)}
          </p>
          {total !== null && (
            <p className="text-sm font-bold">
              {managedBilling ? "First invoice" : "Monthly"}{" "}
              {taxAdded ? "subtotal" : "total"}:{" "}
              {money({ amount: total, currency })}
              {taxAdded && " plus applicable sales tax"}
            </p>
          )}
          <label className="block text-sm font-bold">
            Delivery country
            <select
              required
              name="country"
              value={fields.country}
              disabled={pending || quoting}
              onChange={(event) => {
                setFields(previous => ({ ...previous, country: event.target.value }));
                setQuote(null);
                setConsent(false);
                key.current = undefined;
              }}
              className="mt-2 block w-full rounded-xl border bg-background p-3"
            >
              {countries.map((c) => (
                <option key={c} value={c}>
                  {new Intl.DisplayNames(["en"], { type: "region" }).of(c) ?? c}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-start gap-3 text-sm leading-6">
            <input
              required
              name="consent"
              disabled={shippingPending}
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              type="checkbox"
              className="mt-1.5 size-4 accent-primary"
            />
            <span>
              {total === null
                ? dynamicShipping
                  ? "Calculate shipping to review your total before agreeing to the membership."
                  : "The full monthly total will be available once the shipping fee is set. Checkout is closed."
                : firstMonth
                  ? `I authorize a first payment of ${money({ amount: total, currency })}${taxAdded ? " plus applicable sales tax" : ""} on ${firstDate}, including shipping${extras.length ? " and one-time extras" : ""}. ${tier.name} renews at ${money({ amount: billing.amount, currency })} every ${billingMonths === 1 ? "month" : billingMonths + " months"} on the 1st until I cancel. Shipping is charged on the 1st each month, including prepaid months. We’ll email your total at least seven days before each renewal payment.`
                : managedBilling
                  ? `I agree to ${money({ amount: billing.amount, currency })} for ${billingMonths} month${billingMonths === 1 ? "" : "s"} of ${tier.name}, renewing at that interval until I cancel renewal. Shipping is charged separately each month at the quoted carrier price, plus applicable tax. Future automatic payments follow an itemized email delivered at least seven days beforehand. I will save my card, then review and pay the first invoice to confirm my membership.`
                  : `I agree to ${money({ amount: total, currency })}${taxAdded ? " plus applicable sales tax" : ""} per month for ${tier.name}${tier.shipping ? ", including the separately listed shipping fee" : ""}, starting today and renewing monthly until I cancel future renewals.`}
            </span>
          </label>
          <Button
            type="submit"
            disabled={pending || fixture || shippingPending || full || missingRelease}
            className="h-auto min-h-10 w-full whitespace-normal py-3"
          >
            {full
              ? tier.id === "grimm_keeper"
                ? "Vaulted for now"
                : "Sold out"
              : shippingPending
                ? dynamicShipping
                  ? "Calculate shipping to continue"
                  : "Shipping fee pending · checkout closed"
                : fixture
                  ? "Fixture preview · checkout disabled"
                  : pending
                    ? "Opening secure checkout…"
                    : managedBilling
                      ? firstMonth ? "Save card for " + firstDate : "Save card and review first invoice"
                      : sandbox
                        ? "Join in Stripe sandbox"
                        : `Join ${tier.name}`}
          </Button>
          <p className="text-xs leading-5 text-muted-foreground">
            Pay securely with Stripe, then manage your
            membership in your account.
          </p>
          {error && (
            <p role="alert" className="text-sm font-semibold text-red-800">
              {error}
            </p>
          )}
          {signInElsewhere && <a href={membershipSignInUrl(membershipPage(tier))} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Sign in in a new tab<span className="sr-only"> (opens in a new tab)</span></a>}
        </div>
      </div>
    </form>
  );
}
export function TrackingForm({
  id,
  tracking,
  fixture = false,
}: {
  id: string;
  tracking?: { number: string; url: string };
  fixture?: boolean;
}) {
  return (
    <div className="space-y-5">
      <ClubAction
        endpoint="/api/grimmunity/admin"
        fields={{ action: "ship", id }}
        submitLabel="Mark dispatched"
        disabled={fixture}
      >
        <label className="block text-sm font-semibold">
          Tracking number
          <Input
            name="number"
            required
            maxLength={150}
            defaultValue={tracking?.number}
            readOnly={!!tracking}
          />
        </label>
        <label className="block text-sm font-semibold">
          Tracking link (optional)
          <Input
            name="url"
            type="url"
            placeholder="https://…"
            defaultValue={tracking?.url}
            readOnly={!!tracking}
          />
        </label>
      </ClubAction>
      <details>
        <summary className="cursor-pointer text-sm font-bold">
          Correct the packing address
        </summary>
        <ClubAction
          endpoint="/api/grimmunity/admin"
          fields={{ action: "unlock", id }}
          disabled={fixture}
        >
          <label className="block text-sm">
            Reason
            <textarea
              name="note"
              required
              minLength={8}
              maxLength={1000}
              className="mt-2 block w-full rounded-xl border p-3"
            />
          </label>
          <p className="text-xs">
            Update delivery details in Stripe, unlock, and lock again to use the
            corrected address. The previous snapshot remains in the audit
            history.
          </p>
        </ClubAction>
      </details>
    </div>
  );
}
export function EditionForm() {
  return (
    <ClubAction
      endpoint="/api/grimmunity/editions"
      fields={{ action: "edition" }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          Edition month
          <Input type="month" name="month" required />
        </label>
        <label>
          Subscriber design name
          <Input name="title" required maxLength={120} />
        </label>
        {(
          [
            "enrollment_open",
            "enrollment_close",
            "payment_cutoff",
            "address_cutoff",
            "dispatch_start",
            "dispatch_end",
          ] as const
        ).map((name) => (
          <label key={name} className="text-sm capitalize">
            {name.replaceAll("_", " ")}
            <Input name={name} type="datetime-local" required />
          </label>
        ))}
        <label>
          Availability
          <select
            name="state"
            className="block w-full rounded-xl border bg-background p-3"
          >
            <option value="draft">Draft</option>
            <option value="open">Open during enrollment window</option>
            <option value="closed">Closed</option>
            <option value="vaulted">Vaulted</option>
          </select>
        </label>
      </div>
      <p className="text-sm text-muted-foreground">
        All times are America/Boise. Closing times are exclusive. Capacity and
        retained copies use the approved program configuration. Schedules cannot
        change after a checkout or payment references the edition.
      </p>
    </ClubAction>
  );
}
