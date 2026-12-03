import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { homepageModes } from "../.storybook/modes";
import { liveShowsFixture } from "../.storybook/fixtures/live-shows";
import { LiveShowsContext } from "./live-shows-provider";
import { WhatnotShop } from "./whatnot-shop";
import { Homepage } from "@/components/homepage";
import { SiteHeader } from "@/components/siteHeader";
import { Footer } from "@/components/Footer";
import { ProductList } from "@/components/product-list";
import { EmailSignupForm } from "@/components/email-signup-form";
import { CartProvider } from "@/lib/cart-context";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import type { ProductWithPrice } from "@/lib/schema";
const products: ProductWithPrice[] = [
  {
    id: "story-archie",
    name: "Archie · display sample",
    images: ["/showcase/archie-dressed-up.jpg"],
    description: "Storybook sample only.",
    price: { id: "price_story_archie", amount: 24, display_amount: "$24.00" },
    metadata: { stock: 6, status: "available" },
  },
  {
    id: "story-butterfly",
    name: "Butterfly · display sample",
    images: ["/showcase/butterfly-battle-bot-color.jpg"],
    description: "Storybook sample only.",
    price: {
      id: "price_story_butterfly",
      amount: 30,
      display_amount: "$30.00",
    },
    metadata: { stock: 0, status: "madeToOrder", madeToOrder: true },
  },
  {
    id: "story-no-photo",
    name: "Sample without a photo",
    images: [],
    price: { id: "price_story_no_photo", amount: 15, display_amount: "$15.00" },
    metadata: { stock: 4, status: "available" },
  },
  {
    id: "story-soon",
    name: "Upcoming piece · display sample",
    images: ["/showcase/archie-without-hat.jpg"],
    price: { id: "price_story_soon", amount: 18, display_amount: "$18.00" },
    metadata: { status: "comingSoon" },
  },
];
function FirstRelease({ stripeShop = false }: { stripeShop?: boolean }) {
  return (
    <CartProvider storageKey="storybook-first-release">
      <TooltipProvider>
        <SiteHeader showCart={stripeShop} />
        <main>
          <Homepage
            initialNow={liveShowsFixture.fixedNow.toISOString()}
            stripeShop={stripeShop}
            catalog={stripeShop ? (
              <div>
                <p className="mb-5 rounded-xl border border-border bg-surface p-4 text-sm">
                  Storybook catalog examples. Photos illustrate layout; sample
                  names, prices, and availability are not live offers.
                </p>
                <ProductList initialList={{ data: products, has_more: false }} searchInputId="shop-search" />
              </div>
            ) : <WhatnotShop searchInputId="shop-search" pieces={[{
              note: "A strung, hand-painted instrument that glows under black light.",
              id: "lyre", title: "The Devil’s Favorite Lyre", image: "/showcase/devils-favorite-lyre-glow.jpg",
              href: "https://www.whatnot.com/listing/TGlzdGluZ05vZGU6MjM5ODE4MzIyMg==",
            }]} />}
            newsletter={
              <EmailSignupForm
                subscribe={async () => {
                  /* Local demonstration; no email is sent. */
                }}
              />
            }
          />
        </main>
        <Footer />
        <Toaster />
      </TooltipProvider>
    </CartProvider>
  );
}
const meta = {
  title: "First release/Homepage",
  component: FirstRelease,
  decorators: [(Story) => <LiveShowsContext.Provider value={liveShowsFixture}><Story /></LiveShowsContext.Provider>],
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Pop-Up-Palooza" })).toBeVisible();
    await expect(canvas.getByText(/Wed, Dec 2, 2026/)).toHaveTextContent("12:24 PM MST");
  },
  parameters: {
    layout: "fullscreen",
    a11y: { test: "error" },
    docs: {
      // Each full page needs its own document for in-page navigation and focus targets.
      story: { inline: false, height: "80vh" },
      description: {
        component:
          "Local brand review. Catalog items are labeled fixtures. Newsletter submissions are simulated; nothing is sent or published.",
      },
    },
  },
} satisfies Meta<typeof FirstRelease>;
export default meta;
type Story = StoryObj<typeof meta>;
// Keep the export name so existing links to the storefront story still resolve.
export const Desktop: Story = {
  name: "Whatnot Catalog",
  parameters: { chromatic: { modes: homepageModes } },
};

export const StripeCatalog: Story = { args: { stripeShop: true } };
