import { z } from "zod";
import { one, type DB } from "./db";
import type { Edition, Membership } from "./model";

export type KeeperRelease = { month: string; image?: string };
type Photo = { src: string; releasedOn: string };

// Server-only catalog. Use the actual Boise release date, which can be later
// than the first day of the membership month. Never serialize the catalog.
const photos: Record<string, Photo> = {};

export function visiblePhoto(photo: Photo | undefined, now: Date) {
  if (!photo || !z.iso.date().safeParse(photo.releasedOn).success) return;
  const [year, month, day] = photo.releasedOn.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + 2, 0)).getUTCDate();
  const reveal = new Date(Date.UTC(year, month + 1, Math.min(day, lastDay)));
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Boise", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  if (today >= reveal.toISOString().slice(0, 10))
    return photo.src;
}

// A seat in this month's packing batch is still required. For older designs,
// count actual copies and commitments separately, once per member. Existing
// subscriptions without a sequence follow the calendar as before.
async function availablePastReleases(
  db: DB,
  current: Edition,
  claim?: { memberId: string; month: string; rolling: boolean },
) {
  const past = await db.query<{ month: string }>(
    `WITH allocated AS (
       SELECT COALESCE(i.tier_snapshot->>'keeper_release',batch.month) AS month, i.membership_id
       FROM grim.entitlements i JOIN grim.editions batch ON batch.id=i.edition_id
       WHERE batch.program_id=$1 AND i.allocated AND i.tier_snapshot->>'id'='grimm_keeper'
       UNION
       SELECT jsonb_array_elements_text(i.tier_snapshot->'keeper_extras'),i.membership_id
       FROM grim.entitlements i JOIN grim.memberships m ON i.membership_id=m.id
       WHERE m.program_id=$1 AND i.allocated AND i.tier_snapshot->>'id'='grimm_keeper'
     ), releases AS (
       SELECT month, period_open, period_close,
              (tier_allocations->'grimm_keeper'->>'capacity')::int AS capacity
       FROM grim.editions edition WHERE program_id=$1 AND period_close<=$2
         AND ($3::text IS NULL OR month=$3)
         -- Rolling enrollment can release a design on an existing draft schedule.
         AND (state IN ('open','closed') OR (state='draft' AND
           ($4 OR EXISTS (SELECT 1 FROM allocated a WHERE a.month=edition.month))))
         AND tier_allocations ? 'grimm_keeper'
     ), commitments AS (
       SELECT month, membership_id FROM allocated
       UNION
       SELECT e.month, r.membership_id FROM grim.reservations r
       JOIN grim.memberships m ON m.id=r.membership_id
       JOIN grim.editions batch ON batch.id=r.edition_id
       JOIN releases e ON e.month>=batch.month OR r.tier_snapshot->'keeper_sequence' ? e.month OR r.tier_snapshot->'keeper_extras' ? e.month
       WHERE r.program_id=$1 AND r.tier_snapshot->>'id'='grimm_keeper'
         AND r.membership_id IS DISTINCT FROM $5::uuid AND (
         r.state IN ('creating','open','review') OR
         (r.state='converted' AND (m.seat_held OR
           e.month=COALESCE(r.tier_snapshot->'keeper_sequence'->>0,batch.month) OR
           (m.period_start>=e.period_open AND m.period_start<e.period_close)))
       )
     )
     SELECT e.month FROM releases e LEFT JOIN commitments c ON c.month=e.month
     GROUP BY e.month,e.capacity HAVING count(c.membership_id)<e.capacity
       AND count(*) FILTER (WHERE c.membership_id=$5)=0 ORDER BY e.month DESC`,
    [current.program_id, current.period_open, claim?.month, claim?.rolling ?? false, claim?.memberId],
  );
  return past.rows;
}

export async function keeperReleases(db: DB, current: Edition, now: Date): Promise<KeeperRelease[]> {
  const past = await availablePastReleases(db, current);
  return [
    { month: current.month },
    ...past.map(({ month }) => {
      const image = visiblePhoto(photos[month], now);
      return image ? { month, image } : { month };
    }),
  ];
}

// Anchor by delivery period, never webhook arrival or prepaid term length.
// The first Stripe period can begin just after a Boise month boundary.
export async function keeperReleaseForPeriod(db: DB, member: Membership, batch: Edition) {
  const sequence = member.tier_snapshot.keeper_sequence;
  if (!sequence) return batch;
  const signup = sequence.at(-1)!;
  let anchor = signup;
  if (member.tier_snapshot.billing) {
    const initial = await one<{ month: string }>(db,
      `SELECT to_char(period_start AT TIME ZONE 'America/Boise','YYYY-MM') AS month
       FROM grim.billing_cycles WHERE membership_id=$1 AND initial`, [member.id]);
    if (!initial) return;
    anchor = initial.month;
  }
  const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
  const offset = batch.month === signup ? 0 : index(batch.month) - index(anchor);
  if (offset < 0) return;
  const [year, startMonth] = signup.split("-").map(Number);
  const month = sequence[offset] ?? new Date(Date.UTC(year, startMonth + offset - sequence.length))
    .toISOString().slice(0, 7);
  if (month === batch.month) return batch;
  // Recheck against other holds and paid copies before notice, payment and
  // allocation. A retry must never create a second copy of the same design.
  const releases = await availablePastReleases(db, batch, {
    memberId: member.id,
    month,
    rolling: !!member.tier_snapshot.rolling_signup_at && month >= signup,
  });
  return releases[0];
}
