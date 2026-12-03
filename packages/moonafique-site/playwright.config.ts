import { defineConfig } from "playwright/test";

const origin = "http://127.0.0.1:3174";

export default defineConfig({
  testDir: "./tests/storefront-browser",
  outputDir: ".next/playwright-results",
  timeout: 60_000,
  use: {
    baseURL: origin,
    channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL,
    isMobile: true,
    hasTouch: true,
  },
  projects: [320, 390].map(width => ({
    name: `mobile-${width}`,
    use: { viewport: { width, height: 844 } },
  })),
  webServer: {
    command: "pnpm exec next dev --hostname 127.0.0.1 --port 3174",
    url: `${origin}/about`,
    env: {
      // Exercise the real catalog outage path without contacting a seller account.
      STRIPE_STOREFRONT_ENABLED: "true",
      STRIPE_SECRET_KEY: "",
      WHATNOT_API_TOKEN: "",
      WHATNOT_INVENTORY_API_TOKEN: "",
      // The public routes still run AuthKit middleware and need local-only settings.
      WORKOS_API_KEY: "sk_test_storefront_browser",
      WORKOS_CLIENT_ID: "client_storefront_browser",
      WORKOS_COOKIE_PASSWORD: "storefront-browser-test-cookie-password",
      NEXT_PUBLIC_WORKOS_REDIRECT_URI: `${origin}/callback`,
    },
  },
});
