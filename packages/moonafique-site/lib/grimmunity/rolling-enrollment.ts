import { nextFirst } from "./calendar";
import { randomUUID } from "node:crypto";
import { one, type DB } from "./db";
import type { Edition, Program } from "./model";
import { tierAllocations, type ClubId } from "./tiers";

function enrollmentSetting(club: ClubId) {
  return club === "aceo" ? process.env.ACEO_ROLLING_MEMBERSHIPS : process.env.GRIM_ROLLING_MEMBERSHIPS;
}

export function rollingMembershipsConfigured(club: ClubId) {
  return ["open", "paused"].includes(enrollmentSetting(club) ?? "");
}

export function rollingEnrollment(club: ClubId) {
  return enrollmentSetting(club) === "open";
}

export function enrollmentAllowed(club: ClubId, previouslyEnabled: boolean) {
  if (rollingMembershipsConfigured(club)) return rollingEnrollment(club);
  return previouslyEnabled;
}

export async function monthlyEdition(db: DB, program: Program, date: Date, rolling: boolean) {
  const lookup = () => one<Edition>(db,
    "SELECT * FROM grim.editions WHERE program_id=$1 AND period_open<=$2 AND period_close>$2",
    [program.id, date]);
  const saved = await lookup();
  if (saved || !rolling) return saved;
  // Each collection controls signup independently of this shared fulfillment month.
  await db.query(`
    WITH bounds AS (
      SELECT date_trunc('month', $3::timestamptz AT TIME ZONE 'America/Boise') AS first
    ), dates AS (
      SELECT to_char(first,'YYYY-MM') AS month, first AT TIME ZONE 'America/Boise' AS start,
        (first + interval '1 month') AT TIME ZONE 'America/Boise' AS finish,
        (first + interval '1 month 14 days') AT TIME ZONE 'America/Boise' AS cutoff,
        (first + interval '1 month 21 days') AT TIME ZONE 'America/Boise' AS dispatch_end FROM bounds
    )
    INSERT INTO grim.editions(id,program_id,month,title,capacity,retained_copies,tier_allocations,
      period_open,period_close,enrollment_open,enrollment_close,payment_cutoff,address_cutoff,dispatch_start,dispatch_end,state)
    SELECT $1,$2,month,'Moonafique collections · '||month,$4,$5,$6,start,finish,start,finish,
      cutoff,cutoff,cutoff,dispatch_end,'closed' FROM dates ON CONFLICT(program_id,month) DO NOTHING`,
    [randomUUID(), program.id, date, program.member_cap, program.retained_copies, tierAllocations(program.tiers)]);
  return lookup();
}

export function calendarSignup(program: Program, rolling: boolean) {
  return rolling && program.billing_policy === "notice_shipping_v1" &&
    process.env.GRIM_FIRST_OF_MONTH === "approved";
}

export async function signupEdition(db: DB, program: Program, now: Date, rolling: boolean) {
  if (rolling) {
    const edition = await monthlyEdition(db, program, calendarSignup(program, rolling) ? nextFirst(now) : now, true);
    return edition?.state !== "vaulted" ? edition : undefined;
  }
  return one<Edition>(db, `SELECT * FROM grim.editions WHERE program_id=$1 AND state='open'
    AND enrollment_open<=$2 AND enrollment_close>$2 ORDER BY enrollment_open LIMIT 1`, [program.id, now]);
}

export function acceptsPayment(edition: Edition, paidAt: Date, rolling: boolean, firstSignupAt?: string) {
  if (edition.state === "vaulted" || (!rolling && edition.state === "draft")) return false;
  // Honor a new buyer's checkout hold even if the edition's old cutoff has passed.
  // Later payments continue to use the saved recovery deadline.
  const cutoff = Math.max(edition.payment_cutoff.getTime(),
    firstSignupAt ? Date.parse(firstSignupAt) + reservationDurationMs : 0);
  return paidAt.getTime() < cutoff;
}

export const reservationDurationMs = 45 * 60000;
