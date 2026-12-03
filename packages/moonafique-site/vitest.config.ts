import { playwright } from "@vitest/browser-playwright";
import { configDefaults, coverageConfigDefaults, defineConfig } from "vitest/config";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dirname =
  typeof __dirname !== "undefined"
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

// More info at: https://storybook.js.org/docs/writing-tests/test-addon
export default defineConfig({
  plugins: [
    // The plugin will run tests for the stories defined in your Storybook config
    // See options at: https://storybook.js.org/docs/writing-tests/test-addon#storybooktest
    storybookTest({ configDir: path.join(dirname, ".storybook") }),
  ],
  test: {
    name: "storybook",
    // The Storybook addon forwards explicit exclusions when it sets the story globs.
    exclude: configDefaults.exclude,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        launchOptions: {
          channel: process.env.STORYBOOK_BROWSER_CHANNEL ?? "chromium",
        },
      }),
      instances: [{ browser: "chromium" }],
    },
    coverage: {
      // 👇 Add this
      exclude: [
        ...coverageConfigDefaults.exclude,
        "**/.storybook/**",
        // 👇 This pattern must align with the `stories` property of your `.storybook/main.ts` config
        "**/*.stories.*",
        // 👇 This pattern must align with the output directory of `storybook build`
        "**/storybook-static/**",
        "**/node_modules/**",
        "**/*.mjs",
        "**/*.cjs",
        "**/middleware.ts",
        "**/tailwind.config.ts",
        "**/prisma/**",
      ],
    },
  },
});
