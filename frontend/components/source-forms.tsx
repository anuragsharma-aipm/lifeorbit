"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { api, useErrorText, useSend } from "@/lib/api";
import { useProfile } from "@/lib/use-names";
import { Button, Field, Input, Notice, Select } from "./ui";

interface Place { name: string; region: string; country: string; latitude: number; longitude: number }

export function WeatherForm() {
  const t = useTranslations("sources");
  const text = useErrorText();
  const { data: profile } = useProfile();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const set = useSend((p: Place) => ({ path: "/integrations/weather/place", method: "PUT", body: { name: p.name, latitude: p.latitude, longitude: p.longitude } }), { done: t("weather_on"), onSuccess: () => setFound(null) });
  const off = useSend(() => ({ path: "/integrations/weather/place", method: "DELETE" }));
  const search = async () => {
    setBusy(true); setProblem("");
    try { setFound(await api<Place[]>(`/integrations/weather/places?q=${encodeURIComponent(q)}`)); } catch (e) { setProblem(text(e)); }
    setBusy(false);
  };
  if (profile?.location) return <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{t("weather_for", { place: profile.location.name })}</span><Button variant="outline" size="sm" onClick={() => off.mutate()}>{t("turn_off")}</Button></div>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) void search(); }}>
      <Field label={t("place")} hint={t("place_hint")}>{(p) => <div className="flex gap-2"><Input {...p} value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} /><Button type="submit" variant="soft" busy={busy}>{t("search")}</Button></div>}</Field>
      {problem && <Notice tone="gold" className="mt-2"><span role="alert">{problem}</span></Notice>}
      {found && <ul className="mt-2 space-y-1">{found.length === 0 && <li className="text-sm text-muted">{t("no_place")}</li>}{found.map((p) => <li key={`${p.latitude}${p.longitude}`}><Button variant="outline" size="sm" className="w-full justify-start" busy={set.isPending} onClick={() => set.mutate(p)}>{[p.name, p.region, p.country].filter(Boolean).join(", ")}</Button></li>)}</ul>}
    </form>
  );
}

export function FeedForm({ kind }: { kind: "rss" | "ics" }) {
  const t = useTranslations("sources");
  const cat = useTranslations("calendar");
  const [f, setF] = useState({ name: "", url: "", category: "general" });
  const add = useSend(() => ({ path: "/integrations/subscriptions", body: { kind, ...f } }), { done: t("added"), onSuccess: () => setF({ name: "", url: "", category: "general" }) });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
      <Field label={t(`${kind}_url`)} hint={t(`${kind}_hint`)}>{(p) => <Input {...p} required inputMode="url" placeholder={kind === "rss" ? "https://example.com/feed.xml" : "https://…/basic.ics"} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />}</Field>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <Field label={t("source_name")}>{(p) => <Input {...p} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        {kind === "ics" && <Field label={cat("category")}>{(p) => <Select {...p} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{["general", "work", "family", "health", "learning", "finance", "date"].map((k) => <option key={k} value={k}>{cat(`c_${k}` as never)}</option>)}</Select>}</Field>}
        <Button type="submit" variant="soft" busy={add.isPending} disabled={f.url.length < 8}>{t("add_source")}</Button>
      </div>
    </form>
  );
}
