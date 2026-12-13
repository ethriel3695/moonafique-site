import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { money } from "@/lib/grimmunity/model";
import { sandboxTiers } from "@/lib/grimmunity/tiers";
import { JoinForm, type JoinFormFixtureState } from "./actions";
import {
  StoryFrame,
  storyAddress,
  storyAvailability,
  storyPreferences,
  storyTierIds,
  type StoryTierId,
} from "./story-fixtures";

type Args = {
  membership: StoryTierId;
  releases?: "current" | "past" | "missing" | "combined";
  shippingDollars: number;
  quoteState: "not_quoted" | "quoted" | "loading" | "failed" | "expired";
  showAllTiers: boolean;
  soldOut: boolean;
  taxAdded: boolean;
};
function SignupExample(args: Args) {
  const tier = sandboxTiers.find((t) => t.id === args.membership)!;
  const cents = Math.round(args.shippingDollars * 100);
  const fixtureState: JoinFormFixtureState = {
    tierId: tier.id,
    extras: args.releases === "missing" ? ["2026-10"] : args.releases === "combined" ? ["2026-11", "2026-12"] : [],
    address: storyAddress,
    preferredColors: storyPreferences.preferred_colors,
    avoidedColors: storyPreferences.avoided_colors.join(", "),
    ...(args.quoteState === "quoted"
      ? {
          quote: {
            id: "30000000-0000-4000-8000-000000000001",
            rate: {
              amount: cents,
              carrier: "USPS",
              service: "Ground Advantage (example)",
            },
            monthlyTotal: tier.amount + cents,
          },
        }
      : {}),
    quoting: args.quoteState === "loading",
    error:
      args.quoteState === "failed"
        ? "We could not get a shipping rate for this address. Check the address or contact Moonafique."
        : args.quoteState === "expired"
          ? "This shipping quote has expired. Calculate shipping again before continuing."
          : undefined,
  };
  return (
    <StoryFrame
      title={
        args.showAllTiers
          ? "Choose a monthly membership"
          : `${tier.name} monthly cost`
      }
      note="Use Controls to change the membership, example shipping amount, quote state, or sales-tax display. The example shipping price applies to this box."
    >
      <JoinForm
        key={JSON.stringify(args)}
        fixture
        fixtureState={fixtureState}
        managedBilling={!!args.releases}
        firstMonth={args.releases ? "2027-01" : undefined}
        keeperReleases={args.releases === "current" ? [{ month: "2027-01" }] : [
          { month: "2027-01" },
          { month: "2026-12" },
          { month: "2026-11", image: "/showcase/eliza-custom-grimm-front.jpg" },
        ]}
        tiers={args.showAllTiers ? sandboxTiers : [tier]}
        currency="usd"
        countries={["US"]}
        termsVersion="storybook-only"
        taxAdded={args.taxAdded}
        availability={{
          ...storyAvailability,
          ...(args.soldOut ? { [tier.id]: { full: true, remaining: 0 } } : {}),
        }}
      />
    </StoryFrame>
  );
}
const meta = {
  title: "Memberships/Signup and monthly totals",
  component: SignupExample,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "The real signup form with presentation-only states. Every action remains disabled. Change shippingDollars in Controls to compare the recurring total; tax is added at checkout when shown.",
      },
    },
  },
  args: {
    membership: "grimm_starter",
    shippingDollars: 6.25,
    quoteState: "quoted",
    showAllTiers: false,
    soldOut: false,
    taxAdded: false,
  },
  argTypes: {
    membership: {
      name: "Membership",
      control: {
        type: "select",
        labels: {
          grimm_starter: "The Grimm Path · $15",
          grimm_keeper: "Grimmoire Collection · $30",
          aceo_prints: "ACEO Prints · $10",
          aceo_originals: "ACEO Originals · $20",
        },
      },
      options: storyTierIds,
    },
    shippingDollars: {
      name: "Shipping / month ($)",
      control: { type: "number", min: 0.01, max: 50, step: 0.25 },
      description:
        "Illustrative monthly postage in dollars; not a live Shippo quote.",
    },
    quoteState: {
      name: "Shipping quote state",
      control: "select",
      options: ["not_quoted", "quoted", "loading", "failed", "expired"],
    },
    showAllTiers: { name: "Show all membership choices", control: "boolean" },
    soldOut: { name: "Selected membership is full", control: "boolean" },
    taxAdded: { name: "Sales tax added at checkout", control: "boolean" },
  },
} satisfies Meta<typeof SignupExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ChooseYourMembership: Story = {
  args: { showAllTiers: true, quoteState: "not_quoted" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    if (!args.showAllTiers) return;
    await userEvent.click(canvas.getByRole("radio", { name: "Grimmoire Collection" }));
    await expect(
      canvas.queryByText("Make the mystery a little more you"),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Calculate shipping to continue" }),
    ).toBeDisabled();
  },
};
export const StarterBeforeShipping: Story = {
  args: { quoteState: "not_quoted" },
};
export const StarterWithShipping: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    if (args.quoteState === "quoted") {
      const tier = sandboxTiers.find((t) => t.id === args.membership)!;
      const total = money({
        amount: tier.amount + Math.round(args.shippingDollars * 100),
        currency: "usd",
      });
      await expect(
        canvas.getByText(
          `Monthly ${args.taxAdded ? "subtotal" : "total"}: ${total}${args.taxAdded ? " plus applicable sales tax" : ""}`,
        ),
      ).toBeVisible();
      if (!args.soldOut)
        await expect(
          canvas.getByRole("button", {
            name: "Fixture preview · checkout disabled",
          }),
        ).toBeDisabled();
    }
    if (args.membership === "grimm_starter")
      await expect(
        canvas.getByRole("combobox", { name: "Preferred color 1" }),
      ).toHaveValue("Purple");
  },
};
export const KeeperWithShipping: Story = {
  args: { membership: "grimm_keeper" },
};
export const ACEOPrintsWithShipping: Story = {
  args: { membership: "aceo_prints" },
};
export const ACEOOriginalsWithShipping: Story = {
  args: { membership: "aceo_originals" },
};
export const HigherShippingCost: Story = {
  args: { membership: "grimm_keeper", shippingDollars: 8.95 },
};
export const LowerMailerShippingExample: Story = {
  args: { membership: "aceo_prints", shippingDollars: 4.75 },
  parameters: {
    docs: {
      description: {
        story:
          "A hypothetical lower mailer rate, not a verified price. The actual 6 oz mailer can cost the same as the 8 oz Grimm box.",
      },
    },
  },
};
export const SalesTaxAddedAtCheckout: Story = {
  args: { membership: "grimm_keeper", taxAdded: true },
};
export const LoadingShippingQuote: Story = { args: { quoteState: "loading" } };
export const ShippingQuoteFailed: Story = { args: { quoteState: "failed" } };
export const ShippingQuoteExpired: Story = { args: { quoteState: "expired" } };
export const KeeperSoldOut: Story = {
  args: { membership: "grimm_keeper", soldOut: true },
};

export const ChoosePastGrimm: Story = {
  args: { membership: "grimm_keeper", releases: "past" },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText("Your first delivery · January 2027")).toBeVisible();
    await expect(canvas.getByRole("img", { name: "November 2026 Grimmoire Grimm" })).toBeVisible();
    await expect(canvas.queryByRole("img", { name: /December/ })).not.toBeInTheDocument();
    const consent = canvas.getByRole("checkbox", { name: /I authorize/ });
    await userEvent.click(consent);
    const november = canvas.getByRole("checkbox", { name: /Add November/ });
    await userEvent.click(november);
    await expect(consent).not.toBeChecked();
    await expect(consent).toBeDisabled();
    await expect(canvas.getByText("One-time extras · $30.00")).toBeVisible();
    await userEvent.click(canvas.getByRole("checkbox", { name: /Add December/ }));
    await expect(canvas.getByText("One-time extras · $60.00")).toBeVisible();
    await userEvent.click(november);
    await expect(canvas.getByText("One-time extras · $30.00")).toBeVisible();
  },
};
export const CombinedShipping: Story = {
  args: { membership: "grimm_keeper", releases: "combined", shippingDollars: 10 },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText("First invoice total: $100.00")).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: /6 months/ }));
    await expect(canvas.getByText("First invoice total: $241.00")).toBeVisible();
    await expect(canvas.getByText("Due today · $0.00")).toBeVisible();
  },
};
export const CurrentGrimmOnly: Story = {
  args: { membership: "grimm_keeper", releases: "current" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("First payment · Jan 1, 2027")).toBeVisible();
    await expect(canvas.queryByRole("checkbox", { name: /Add/ })).not.toBeInTheDocument();
  },
};
export const SavedGrimmSoldOut: Story = {
  args: { membership: "grimm_keeper", releases: "missing", quoteState: "not_quoted" },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("no longer available");
    await userEvent.click(canvas.getByRole("button", { name: "Remove unavailable picks" }));
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};
export const CheckingShippingForGrimmoire: Story = {
  args: { membership: "grimm_keeper", releases: "past", quoteState: "loading" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("checkbox", { name: /Add November/ })).toBeDisabled();
  },
};
export const NextMonthArt: Story = {
  args: { membership: "aceo_prints", releases: "current" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("First payment · Jan 1, 2027")).toBeVisible();
    await expect(canvas.queryByText(/Add past Grimms/)).not.toBeInTheDocument();
  },
};
