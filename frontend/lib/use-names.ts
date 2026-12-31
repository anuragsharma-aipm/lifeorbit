"use client";

import { useFormatter, useTranslations } from "use-intl";
import { useApi } from "./api";
import type { Dimension, Orbit, Profile } from "./types";

export const useProfile = () => useApi<Profile>("/profile");
export const useOrbit = () => useApi<Orbit>("/life");

/** Default life areas follow the language. A name the person typed is shown as they wrote it. */
export function useDimensionName() {
  const t = useTranslations("dimensions");
  return (d: Pick<Dimension, "key" | "name"> | undefined | null) => (!d ? "" : d.name || (d.key ? t(d.key as never) : ""));
}

export function useDates() {
  const f = useFormatter();
  // Plain dates have no time or zone. Reading them at noon UTC stops them moving to another day.
  const plain = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`);
  return {
    day: (d: string) => f.dateTime(plain(d), { day: "numeric", month: "short", timeZone: "UTC" }),
    full: (d: string) => f.dateTime(plain(d), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
    long: (d: string) => f.dateTime(plain(d), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
    weekday: (d: string, style: "short" | "narrow" | "long" = "short") => f.dateTime(plain(d), { weekday: style, timeZone: "UTC" }),
    month: (d: string) => f.dateTime(plain(d), { month: "long", year: "numeric", timeZone: "UTC" }),
    time: (d: string) => f.dateTime(new Date(d), { hour: "numeric", minute: "2-digit" }),
    moment: (d: string) => f.dateTime(new Date(d), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
    ago: (d: string) => f.relativeTime(new Date(d), new Date()),
    /** 0 is Monday, as in the API. */
    weekdayName: (i: number, style: "short" | "long" | "narrow" = "short") => f.dateTime(new Date(Date.UTC(2024, 0, 1 + i, 12)), { weekday: style, timeZone: "UTC" }),
  };
}

export const addDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const mondayOf = (d: string) => addDays(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5);
export const num = (s: string) => (s.trim() === "" || Number.isNaN(Number(s)) ? null : Number(s));
/** The calendar day of a moment, in a given zone. */
export const localDay = (iso: string, zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
/** Reads a date and time typed in one zone, and returns the moment it means. */
export function zoned(day: string, time: string, zone: string): string {
  const asUtc = Date.parse(`${day}T${time}:00Z`);
  const offset = (at: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - at;
  };
  return new Date(asUtc - offset(asUtc - offset(asUtc))).toISOString();
}
