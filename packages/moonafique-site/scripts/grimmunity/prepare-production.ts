import { database, one } from "../../lib/grimmunity/db";
import { aceoPurchaseEmailCutoff, automaticMailScope, purchaseReceiptCutoff } from "../../lib/grimmunity/outbox";
import { StripeGateway, grimStripe } from "../../lib/grimmunity/stripe-gateway";
import { shippoConfigured } from "../../lib/shippo";
import type { Program } from "../../lib/grimmunity/model";
import { clubIds } from "../../lib/grimmunity/tiers";
import { rollingEnrollment } from "../../lib/grimmunity/rolling-enrollment";
import { migrate } from "../../lib/grimmunity/migrations";

async function main() {
  if (process.env.VERCEL_ENV !== "production" || process.env.GRIM_MODE !== "live")
    throw new Error("Production preparation requires live mode on Vercel Production.");
  const expected = process.env.GRIM_EXPECTED_NEON_PROJECT_ID;
  if (!expected || process.env.GRIM_NEON_PROJECT_ID !== expected)
    throw new Error("The connected Neon project does not match the production database.");
  const pool = database();
  try {
    const schema = await one<{ present: boolean }>(pool, "SELECT to_regclass('grim.program') IS NOT NULL AS present");
    if (schema?.present && await one(pool, "SELECT id FROM grim.program WHERE id='sandbox'"))
      throw new Error("Refusing to use a sandbox database for production.");
    if (process.env.GRIM_CUSTOMER_PURCHASE_EMAILS_FROM) {
      const cutoff = purchaseReceiptCutoff();
      if (!cutoff || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL)
        throw new Error("Membership purchase email settings are incomplete.");
      console.log("Membership purchase receipts configured. Stripe payment cutoff:", cutoff.toISOString(), "Mail scope:", automaticMailScope());
    }
    const aceoStart = aceoPurchaseEmailCutoff();
    if (aceoStart) {
      const owner = process.env.GRIM_STAFF_NOTIFICATION_EMAIL || process.env.CUSTOM_REQUEST_STAFF_EMAIL;
      if (!owner || !purchaseReceiptCutoff() || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL)
        throw new Error("ACEO purchase email settings are incomplete.");
      console.log("ACEO owner and buyer confirmations configured from", aceoStart.toISOString());
    }
    await migrate(pool);
    const openClubs = clubIds.filter(rollingEnrollment);
    if (openClubs.length) {
      const program = await one<Program>(pool, "SELECT * FROM grim.program WHERE id='live'");
      if (!program?.enabled || !program.approved_at || program.billing_policy !== "notice_shipping_v1")
        throw new Error("The live membership program is not ready for rolling enrollment.");
      if (!shippoConfigured("live") || !process.env.GRIM_RESEND_WEBHOOK_SECRET || !process.env.GRIM_STRIPE_WEBHOOK_SECRET ||
          !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL || !purchaseReceiptCutoff())
        throw new Error("Rolling membership shipping, payment, or email configuration is incomplete.");
      await new StripeGateway(grimStripe("live")).checkConfiguration(program);
      console.log("Verified year-round enrollment, live Stripe prices and member portal for", openClubs.join(", "));
    }
    if (process.env.GRIM_PRODUCTION_SETUP === "draft") {
      const { prepareLiveDraft } = await import("./prepare-live-draft");
      await prepareLiveDraft(pool);
    }
    if (process.env.GRIM_INTEREST_SMOKE_CLEANUP === "approved") {
      const result = await pool.query("DELETE FROM grim.interest WHERE mode='live' AND email='grimmunity-launch-smoke-20261024@example.invalid'");
      console.log(`Removed ${result.rowCount} synthetic interest smoke-test record(s).`);
    }
    console.log("Grimmunity production schema verified. Enrollment approval was not changed.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error && /^(The live membership program|Rolling membership shipping|invalid_price|invalid_portal|billing_unavailable|tiers_not_ready)/.test(error.message)) console.error(error.message);
  console.error("Grimmunity production preparation failed. Check the environment, expected Neon project, and connectivity.");
  process.exitCode = 1;
});
