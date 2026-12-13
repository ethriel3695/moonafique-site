import { z } from "zod";

export const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const extraMonths = z.array(monthKey).refine(
  months => new Set(months).size === months.length, "Choose each design once.",
);
export const extraPrice = 3000;

export function boiseMonth(date: Date) {
  return new Intl.DateTimeFormat("sv-SE", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Boise",
  }).format(date).slice(0, 7);
}

// The existing daily job runs at 12 UTC, on the same calendar day in Boise.
export function firstOfMonth(month: string, offset = 0) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1, 12));
}

export function nextFirst(now: Date) {
  return firstOfMonth(boiseMonth(now), 1);
}

export function onChargeDay(now: Date, target: Date) {
  return now >= target && new Intl.DateTimeFormat("sv-SE", {timeZone: "America/Boise"})
    .format(now) === target.toISOString().slice(0, 10);
}
