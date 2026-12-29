# Monthly membership fulfillment

Updated December 15, 2026. Use [the staff dashboard](https://www.moonafique.com/admin/grimmunity) with an approved Moonafique staff account. See [the current offer](collections-and-shipping.md) for contents, prices, capacities, and package profiles.

## Staff access

Find each person by their sign-in email under **Users** in the matching WorkOS environment. Copy the exact `user_…` ID into the appropriate comma-separated list. Keep the limited roles in local settings until the role changes are approved for deployment.

| Setting | Access |
| --- | --- |
| `GRIM_CUSTOMS_STAFF_USER_IDS` | View the [custom request queue](/admin/customs), contact details and private reference photos. Edit notes and status. |
| `GRIM_SHIPPING_STAFF_USER_IDS` | View eligible shipments in [Grimmunity](/admin/grimmunity), lock and unlock addresses, export a packing list without invoice IDs, get Shippo rates, **buy postage**, download labels and record dispatch. |
| `GRIM_STAFF_USER_IDS` and `GRIM_ADDITIONAL_STAFF_USER_IDS` | Full administration, including billing, email administration, interest lists and Whatnot reports. |

For both limited roles put the same ID in both limited lists. **Full access takes precedence.** Check that limited users are absent from both full lists. An unlisted account gets a 404 on restricted pages. Customer email preferences and staff notification inbox settings do not grant access. Restart the local server after changing settings. For production, update the Vercel production settings and redeploy only once the role code is ready.

## Existing subscribers on anniversary billing

Opening a previously draft edition makes it eligible for the next daily billing check. Acknowledging an exception only records the staff review. The worker retries the original Stripe draft, checks the payment deadline and existing payments, quotes postage and prepares the invoice. A successful retry clears the matching edition readiness exception. The packing list still requires a verified payment.

For subscribers who joined before rolling enrollment, keep these controls separate.

1. Keep the broad `GRIM_SEND_EMAILS` and `GRIM_MANAGED_COLLECTION` switches disabled for a limited release. Check the membership amount, shipping, tax and delivery address. During a paid six- or twelve-month term the monthly membership amount must be zero.
2. For each authorized invoice, pair its Boise edition month with the lowercase SHA-256 hex digest of the exact Stripe invoice ID, with no trailing newline. Use the format `YYYY-MM:hash`. Put the comma-separated entries in `GRIM_EXISTING_RENEWAL_NOTICES`. Set `GRIM_EXISTING_RENEWAL_COLLECTION` to the separately approved subset, or leave it disabled. A replacement invoice or a new edition requires fresh approval. Redeploy to apply changes.
3. The worker rechecks each invoice and sends only its current notice. If the original date cannot accommodate a full week, the worker replaces an unattempted notice. An uncertain attempt requires review. Verify delivery in **Monthly billing notices**.
4. Collection requires an unchanged invoice, a valid edition, the scheduled date and at least 168 hours since verified delivery. Late delivery requires a fresh notice and waiting period. Do not finalize or collect the Stripe drafts manually.

These controls leave rolling signups and first-of-month plans on their existing schedules. The manual **Run billing checks** button can trigger other configured mail and payment workflows.

## Prepare each month

1. Save the monthly edition schedule in America/Boise time before renewal payments are due.
2. Check the separate tier allocations: Starter uncapped, Keeper 12 plus one retained, ACEO Prints 24, ACEO Originals 12.
3. Prepare the Starter ear option, mystery finish, six emotion faces, two pairs of pants, two boots, and two matching pets.
4. Prepare the Keeper's exclusive paint job and accessories on the Grimm itself. Make 13 Keeper copies, including the retained copy. A stand and separate accessory pack are not promised.
5. Prepare two physical ink prints per ACEO Prints member and one original artwork per ACEO Originals member.
6. Run **Billing checks** and review exceptions. An active subscription or successful checkout screen is not a packing instruction.

Schedules and edition allocations cannot change after a reservation or payment references an edition. Never reopen a vaulted edition to handle a late payment. A missing edition or late recovery requires review.

## First-of-month billing and extra Grimms

This change is staged for local review. Migration 016 adds an empty schedule table and leaves existing subscriptions on their original terms. The calendar applies to rolling Grimm and ACEO memberships with managed shipping. New members save their card at signup. The first payment covers next month’s release, any one-time items, shipping and applicable tax. The daily job targets 12 UTC on the 1st (5 or 6 a.m. Boise). New signups on the 1st also start the following month. The old form closes 31 minutes before the calendar changes to allow Stripe checkout to finish.

A Grimmoire buyer can choose one of each available earlier release for $30 apiece in the first box. Unused drafts, sold-out copies and vaulted editions stay hidden. Paid rolling designs can be available even when the shared schedule says draft. Checkout reserves only the selected extras, and the first paid order lists them under **One-time Grimms**. Existing members who previously chose a sequence keep that sequence. Check both the **Grimmoire release** and **One-time Grimms** columns in the packing CSV.

Use the existing 6-inch cube at 10 oz for one Grimm, an 8-inch cube at 16 oz for two, and a maximum 12-inch cube at 64 oz for seven or more. Estimated sizes for three through six are a 10-inch cube at 24 oz for three and a 12-inch cube at 32, 40 or 48 oz for four, five or six. Confirm actual measurements before launch and weigh each sealed parcel before buying a label.

### Operator rollout

- Test migration 016 and the calendar workflow in a Stripe sandbox first. `GRIM_FIRST_OF_MONTH=approved` enables new calendar signups for the open collections. `GRIM_FIRST_COLLECTION=approved` allows the live worker to prepare and collect those invoices. The flags do not move existing accounts. Keep the current Stripe draft settings intact.
- The app creates separate, itemized Stripe invoices and controls when to request payment. The initial order uses the dated authorization at signup. The worker prepares renewal notices up to 12 days in advance. It must confirm at least seven full days since delivery and an unchanged invoice before a renewal. A missed first or failed notice goes to review. The worker never automatically collects it on another day.
- Send the schedule update separately before moving existing members. Review any unresolved invoices and confirm the current release is paid. From the site package, `pnpm grim calendar-transition <membership-uuid> <notification-UTC-timestamp>` previews the first shipping and membership dates. Use the actual timestamp. With at least nine days left, explicit operator approval, and `GRIM_CALENDAR_TRANSITION=approved`, adding `--apply` saves that individual plan. The command does not send mail or take payment. Disable the transition flag after the reviewed group.
- The switch preserves the prepaid release count. Check the projected dates against each member’s existing paid term. The previous Stripe subscription stays in draft mode, so later anniversary drafts must never be collected or advanced manually. Its saved card funds the calendar invoices. New calendar signups use the customer’s saved card without creating a second subscription. Customer cancellation stops renewals while preserving shipping during paid terms.
- Check worker completion and exception counts on the 1st. The daily job has a bounded time budget. Review any outstanding first-day payments that day. An exception named `edition_not_ready_for_payment` means the release, payment cutoff or eligibility check failed before charging. Confirm the edition state, enrollment type and payment deadline before resolving. Saving a review note does not collect a payment.

### Adding a release photo

Add an entry to the server-side `photos` map in `packages/moonafique-site/lib/grimmunity/keeper-releases.ts` using the edition month, image source and actual Boise release date. For example, a November 15 release would use `"2026-11": { src: "/showcase/november-grimmoire.jpg", releasedOn: "2026-11-15" }`. The signup page receives the URL starting January 15 at midnight in Boise. When the target month is shorter, the last day of that month is used. A missing photo or invalid date leaves the moon icon in place. Files in `public/` are directly accessible by URL, so keep embargoed originals out of that folder until they can be public.

## Pack a paid order

1. Select the month and review each paid order's saved tier and included contents.
2. For Starter, read the saved preferred colors and colors to avoid. Use the paid order's preferences, even if the member changed their account preferences later.
3. Check delivery details and unresolved payment or address exceptions.
4. Choose **Lock for packing**. The website checks payment and saves the address for this shipment.
5. Export the ready packing list if needed. It includes saved contents and color preferences. Keep address exports private.
6. Weigh the sealed parcel and confirm it fits the package profile before buying postage.

Each membership creates one monthly shipment. A customer with both a Grimm and an ACEO membership has separate paid obligations and shipping charges. Do not combine shipments without arranging the fulfillment and shipping-charge adjustment with the operator.

## Buy postage and dispatch

1. On a ready order, choose **Get Shippo rates**.
2. Select the carrier service and review its displayed cost.
3. Confirm the label purchase. Use a Shippo test key only for sandbox orders.
4. Download and print the 4 × 6 label.
5. Dispatch the parcel, then choose **Mark dispatched** to save its tracking and notify the member when member emails are enabled.

If a purchase needs review, choose **Check existing label**. If the site asks for a transaction ID, find the transaction tagged with this order in Shippo. Enter its ID under **Recover existing Shippo label**. The site verifies the order and rate. If the purchase still needs review, choose **Check existing label** again. Contact the operator if the outcome is unclear or you cannot find the transaction.

If Shippo reports that `address_from.phone` is empty, set `SHIPPO_FROM_PHONE` to Moonafique’s business number in Vercel and redeploy. Choose **Check existing label** on the order. When Shippo confirms the purchase failed without issuing a label or tracking, **Get Shippo rates** becomes available again. Get a fresh rate and review the price before buying postage.

Postage purchased elsewhere can be recorded through the manual tracking option when no Shippo purchase is pending or recorded. This does not create or refund postage.

## Address changes

A destination change on a Shippo-rated membership creates a review hold. Confirm the new address and whether the accepted recurring shipping fee is still appropriate. Do not silently increase a member's shipping charge.

Before postage purchase, staff can update delivery details in Stripe, record the correction reason, unlock packing, and lock again. The old packing address remains in the audit history. Unlocking removes any unused label quote. A pending, uncertain, or completed label purchase blocks this correction; resolve that label with the operator first.

## Payment and cancellation

Unpaid, refunded, disputed, or adjusted invoices must not be packed. Review notes acknowledge investigation; they do not release financial holds. **Recheck and release hold** requires a valid fully paid invoice without an active refund or dispute.

Cancellation stops future renewals. Already-paid editions remain due unless refunded. A canceling member keeps the current commitment, so their place cannot be resold into an already-allocated edition. New places become available only when the relevant future allocation allows them.

Keeper's **Vaulted for now** availability message means its twelve places are full. It does not stop paid members receiving future monthly editions. The separate staff **Vaulted** edition state is permanent and requires all paid orders to be shipped or appropriately resolved. Neither action cancels Stripe subscriptions.

Tier switching and automatic rejoining after cancellation are not enabled. Send those requests to the operator; do not manually replace Stripe items.

## Interest list

Interest signup requests launch news, collects no payment, and reserves no place. Use **Export launch interest list** for consented contacts only. Do not add them to a general newsletter without consent. Sending a launch announcement is a separate owner action.
