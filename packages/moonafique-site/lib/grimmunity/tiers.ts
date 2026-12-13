import { z } from "zod";
import { extraMonths, monthKey } from "./calendar";
import { billingOptionSchema, membershipBilling } from "./billing-options";

export const tierIds = [
  "entry",
  "mid",
  "high",
  "grimm_starter",
  "grimm_keeper",
  "aceo_prints",
  "aceo_originals",
] as const;
export const clubIds = ["grimm", "aceo"] as const;
export type ClubId = (typeof clubIds)[number];
const shippingSchema = z
  .object({
    price_id: z.string().startsWith("price_"),
    product_id: z.string().startsWith("prod_"),
    amount: z.number().int().positive(),
  })
  .strict();
export const tierSchema = z
  .object({
    id: z.enum(tierIds),
    name: z.string().min(1).max(60),
    description: z.string().min(1).max(240),
    price_id: z.string().startsWith("price_"),
    product_id: z.string().startsWith("prod_"),
    amount: z.number().int().positive(),
    perks: z.array(z.string().min(1).max(240)).max(12),
    benefits_confirmed: z.boolean(),
    member_cap: z.number().int().positive().nullable().optional(),
    retained_copies: z.number().int().nonnegative().optional(),
    shipping_included: z.boolean().optional(),
    shipping_mode: z.literal("shippo").optional(),
    // Missing means a historical bundled price. Null means shipping billing is
    // not configured and checkout must remain closed. A value recurs monthly.
    shipping: shippingSchema.nullable().optional(),
    // Catalog only until the prepaid billing flow passes verification.
    billing_options: z.array(billingOptionSchema).length(3).optional(),
    billing: billingOptionSchema.optional(),
    // Reserved designs in delivery order, through the signup month.
    keeper_sequence: z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).nonempty().optional(),
    calendar_start: monthKey.optional(),
    keeper_extras: extraMonths.optional(),
    keeper_release: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
    rolling_signup_at: z.iso.datetime().optional(),
  })
  .strict()
  .refine(
    (tier) =>
      !tier.benefits_confirmed || tier.id === "entry" || tier.perks.length > 0,
    "Confirmed memberships must describe their included benefits.",
  )
  .refine(
    (tier) =>
      !tier.billing_options ||
      (new Set(tier.billing_options.map((option) => option.months)).size ===
        3 &&
        new Set(tier.billing_options.map((option) => option.price_id)).size ===
          3 &&
        tier.billing_options.every((option) => {
          const plan = membershipBilling(tier.amount, option.months);
          return (
            option.amount === plan.amount &&
            option.discount === plan.discount &&
            (option.months !== 1 || option.price_id === tier.price_id)
          );
        })),
    "Billing options must match the approved membership-only discounts.",
  )
  .refine(
    (tier) =>
      !tier.billing ||
      (tier.billing.amount ===
        membershipBilling(tier.amount, tier.billing.months).amount &&
        tier.billing.discount ===
          membershipBilling(tier.amount, tier.billing.months).discount &&
        tier.billing_options?.some(
          (option) =>
            option.price_id === tier.billing!.price_id &&
            option.months === tier.billing!.months,
        ) === true),
    "The saved billing option must be one of the approved membership prices.",
  );
export type Tier = z.infer<typeof tierSchema>;
export type TierId = Tier["id"];
export type TierAvailability = Partial<
  Record<TierId, { full: boolean; remaining: number | null }>
>;
export const tiersSchema = z
  .array(tierSchema)
  .min(1)
  .max(4)
  .refine(
    (tiers) =>
      new Set(tiers.map((tier) => tier.id)).size === tiers.length &&
      new Set(tiers.map((tier) => tier.price_id)).size === tiers.length &&
      tiers.every(
        (tier) =>
          !tier.shipping ||
          !tiers.some((other) => other.price_id === tier.shipping!.price_id),
      ),
    "Configure one to four unique memberships with distinct product and shipping Prices.",
  );
export const tierLabels: Record<TierId, string> = {
  entry: "Entry tier",
  mid: "Mid tier",
  high: "High tier",
  grimm_starter: "Grimm subscription",
  grimm_keeper: "Grimm subscription",
  aceo_prints: "ACEO subscription",
  aceo_originals: "ACEO subscription",
};
// Current owner-approved launch offer. Historical tier IDs remain readable.
export const membershipTiers: Omit<Tier, "price_id" | "product_id">[] = [
  {
    id: "grimm_starter",
    name: "The Grimm Path",
    description:
      "Each month we send you a mystery Grimm made for this membership, not the Grimm of the Month. It comes with a gradient or two-toned jacket, accessories, and two different pets.",
    amount: 1500,
    member_cap: null,
    retained_copies: 0,
    shipping: null,
    shipping_mode: "shippo",
    perks: [
      "A mystery Grimm with a gradient or two-toned jacket and a new ear style each month",
      "All six emotion faces",
      "Two pairs of pants and two boots to dress for the monthly theme. Pants and boots may be solid colors.",
      "Two different pets",
      "At least $24 in value for $15",
      "Pick six favorite colors and tell us any you’d rather skip",
    ],
    benefits_confirmed: true,
  },
  {
    id: "grimm_keeper",
    name: "Grimmoire Collection",
    description:
      "This isn’t the Grimm of the Month. Each month, we create a custom-painted Grimm completely unique to this subscription. Your Grimm wears coordinated accessories and comes with one custom-painted pet.",
    amount: 3000,
    member_cap: 12,
    retained_copies: 1,
    shipping: null,
    shipping_mode: "shippo",
    perks: [
      "One custom-painted Grimm each month",
      "A painted finish created exclusively for Grimmoire Collection members",
      "Coordinated accessories worn by your Grimm",
      "One custom-painted pet each month",
    ],
    benefits_confirmed: true,
  },
  {
    id: "aceo_prints",
    name: "ACEO Prints",
    description:
      "We send you PRINTS of original art by the Moonafique family. You’ll get two prints each month, each featuring a different piece of art.",
    amount: 1000,
    member_cap: 24,
    retained_copies: 0,
    shipping: null,
    shipping_mode: "shippo",
    perks: [
      "Two PRINTS delivered each month",
      "Artwork from our original ACEO collections",
      "Small-format art to display, collect, or share",
    ],
    benefits_confirmed: true,
  },
  {
    id: "aceo_originals",
    name: "ACEO Originals",
    description:
      "Each month we send you one of the original art cards our family made for that month’s collection.",
    amount: 2000,
    member_cap: 12,
    retained_copies: 0,
    shipping: null,
    shipping_mode: "shippo",
    perks: [
      "One original ACEO artwork each month",
      "A piece from our new monthly collection",
      "Original art for your own collection",
    ],
    benefits_confirmed: true,
  },
];

export const sandboxTiers: Tier[] = membershipTiers.map((tier) => ({
  ...tier,
  price_id: `price_${tier.id}_fixture`,
  product_id: `prod_${tier.id}_fixture`,
  shipping: null,
}));

export function monthlyAmount(
  tier: Pick<Tier, "amount" | "shipping">,
): number | null {
  return tier.shipping === null
    ? null
    : tier.amount + (tier.shipping?.amount ?? 0);
}

export function shippingLabel(
  tier: Pick<Tier, "shipping" | "shipping_included" | "shipping_mode">,
  currency: string,
): string {
  if (tier.shipping === null)
    return tier.shipping_mode === "shippo"
      ? "Plus shipping calculated for your address"
      : "Plus flat U.S. shipping";
  if (!tier.shipping)
    return tier.shipping_included
      ? "U.S. shipping included"
      : "Shipping included in this saved offer";
  const fee = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(tier.shipping.amount / 100);
  return `Plus ${fee} flat U.S. shipping each month`;
}

export function tierClub(tier: Pick<Tier, "id">): ClubId {
  return tier.id.startsWith("aceo_") ? "aceo" : "grimm";
}
export function clubSoldOut(club: ClubId, availability: TierAvailability) {
  return membershipTiers.filter((tier) => tierClub(tier) === club)
    .every((tier) => availability[tier.id]?.full === true);
}

export type TierAllocation = {
  capacity: number | null;
  retained_copies: number;
};
export type TierAllocations = Partial<Record<TierId, TierAllocation>>;
export function tierAllocations(tiers: Tier[]): TierAllocations | null {
  if (!tiers.every((tier) => tier.member_cap !== undefined)) return null;
  return Object.fromEntries(
    tiers.map((tier) => [
      tier.id,
      {
        capacity: tier.member_cap!,
        retained_copies: tier.retained_copies ?? 0,
      },
    ]),
  );
}

// Refresh public offer wording without rewriting saved paid-member snapshots.
export function publicTierCopy<
  T extends Pick<Tier, "id" | "amount" | "name" | "description" | "perks">,
>(tier: T): T {
  const current = membershipTiers.find(
    (copy) => copy.id === tier.id && copy.amount === tier.amount,
  );
  return current
    ? {
        ...tier,
        name: current.name,
        description: current.description,
        perks: current.perks,
      }
    : tier;
}

export function availabilityLabel(
  tier: Pick<Tier, "id" | "member_cap">,
  availability?: TierAvailability[TierId],
): string | null {
  if (availability?.full || availability?.remaining === 0)
    return tier.id === "grimm_keeper" ? "Vaulted for now" : "Sold out";
  if (typeof availability?.remaining === "number")
    return `${availability.remaining} ${availability.remaining === 1 ? "spot" : "spots"} left`;
  return tier.member_cap ? `${tier.member_cap} spots` : null;
}

export const availabilitySnapshotSchema = z.object({
  editionId: z.string().uuid().nullable(),
  availability: z.partialRecord(
    z.enum(tierIds),
    z.object({
      full: z.boolean(),
      remaining: z.number().int().nonnegative().nullable(),
    }),
  ),
});
