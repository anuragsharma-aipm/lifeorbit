"use client";

import { Select } from "./ui";

const zones = () => { const all = Intl.supportedValuesOf("timeZone"); return all.includes("UTC") ? all : [...all, "UTC"]; };
// Browsers still list some places under an older name.
const MODERN: Record<string, string> = { "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu", "Asia/Rangoon": "Asia/Yangon" };
export const modernZone = (z: string) => MODERN[z] ?? z;

export function ZoneSelect({ id, value, onChange }: { id?: string; value: string; onChange: (z: string) => void }) {
  const list = [...new Set([modernZone(value), ...zones().map(modernZone)])].sort();
  return <Select id={id} value={modernZone(value)} onChange={(e) => onChange(e.target.value)}>{list.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</Select>;
}
