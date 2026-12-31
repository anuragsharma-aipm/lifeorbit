"use client";

import { Archive, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { LineTrend } from "@/components/charts";
import { SuggestionCard, TextLink } from "@/components/shared";
import { SupportCard } from "@/components/support";
import { Button, Chips, Confirm, Dialog, Failed, Field, IconButton, Input, Loading, PageHeader, Slider, Textarea } from "@/components/ui";
import { areaIcon, gapState, GAP_COLOUR, Wheel, WheelKey } from "@/components/wheel";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { Dimension, Orbit, Suggestion } from "@/lib/types";
import { useDates, useDimensionName, useOrbit, useProfile } from "@/lib/use-names";

export default function Page() {
  return <Suspense fallback={<Loading />}><OrbitPage /></Suspense>;
}

function OrbitPage() {
  const t = useTranslations("orbit");
  const text = useErrorText();
  const router = useRouter();
  const f = useFormatter();
  const name = useDimensionName();
  const dates = useDates();
  const { data, error, refetch } = useOrbit();
  const { data: hints } = useApi<Suggestion[]>("/insights");
  const { data: history } = useApi<{ points: { date: string; index: number | null; gap: number | null }[] }>("/life/history");
  const { data: profile } = useProfile();
  const rate = useSearchParams().get("rate") === "1";
  const [rating, setRating] = useState(rate);
  const [support, setSupport] = useState(false);
  const [managing, setManaging] = useState(false);
  const [against, setAgainst] = useState("none");
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!data) return <Loading className="min-h-96" />;
  const cmp = data.compare[against];
  const options = [{ value: "none", label: t("cmp_none") }, ...["previous", "month", "quarter"].filter((k) => data.compare[k]).map((k) => ({ value: k, label: t(`cmp_${k}` as never) }))];
  const rated = data.dimensions.filter((d) => d.rating !== null);
  const widest = [...rated].filter((d) => gapState(d) === "far").sort((a, b) => (b.desired! - b.rating!) * b.weight - (a.desired! - a.rating!) * a.weight).slice(0, 2);
  const there = rated.filter((d) => gapState(d) === "there" && d.weight >= 6).slice(0, 2);
  const mine = (hints ?? []).filter((s) => ["neglected", "shift", "sleep_energy"].includes(s.key)).slice(0, 2);
  const move = cmp && cmp.index !== null && data.index !== null ? data.index - cmp.index : null;

  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")}>
        <Button variant="outline" onClick={() => setManaging(true)}>{t("areas")}</Button><Button onClick={() => setRating(true)}>{data.last_assessed ? t("rate_again") : t("rate_first")}</Button>
      </PageHeader>
      {support && <div className="mb-6"><SupportCard /></div>}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div>
          <Wheel dimensions={data.dimensions} index={data.index} compare={cmp?.ratings} onSelect={(id) => router.push(`/orbit/${id}`)} className="mx-auto w-full max-w-[34rem]" />
          <div className="mt-3 flex justify-center"><WheelKey compared={cmp ? dates.day(cmp.date) : undefined} /></div>
          {options.length > 1 && <div className="mt-4 flex justify-center"><Chips label={t("compare")} value={against} onChange={setAgainst} options={options} /></div>}
          <p className="mt-3 text-center text-xs text-muted">{t("width_note")}</p>
        </div>
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="font-display text-2xl">{t("notice")}</h2>
            {!rated.length && <p className="text-muted">{t("not_rated")}</p>}
            {move !== null && <p>{t(Math.abs(move) < 1 ? "obs_same" : move > 0 ? "obs_up" : "obs_down", { n: Math.abs(Math.round(move)), date: dates.day(cmp.date) })}</p>}
            {widest.map((d) => <p key={d.id}>{t("obs_far", { area: name(d), rating: d.rating!, desired: d.desired!, weight: d.weight })} <TextLink href={`/orbit/${d.id}`}>{t("look")}</TextLink></p>)}
            {there.length > 0 && <p>{t("obs_there", { areas: f.list(there.map(name)) })}</p>}
            {mine.map((s) => <SuggestionCard key={s.signature} s={s} />)}
          </section>
          {profile?.detail_level === "full" && data.index !== null && (
            <details className="text-sm"><summary className="inline-flex min-h-9 items-center font-semibold text-primary">{t("how_index")}</summary><p className="mt-1 text-muted">{t("how_index_text", { index: Math.round(data.index), gap: f.number(data.gap ?? 0, { maximumFractionDigits: 1 }) })}</p></details>)}
          <blockquote className="border-s-2 border-violet ps-4 text-sm text-muted">{profile?.balance_note || t("balance")}<br /><TextLink href="/settings/profile">{t("balance_edit")}</TextLink></blockquote>
        </div>
      </div>

      <section className="mt-12">
        <h2 className="mb-3 font-display text-2xl">{t("table")}</h2>
        <div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-sm">
          <thead className="text-start text-muted"><tr className="border-b border-line">{["area", "now", "wanted", "importance", "distance"].map((k) => <th key={k} scope="col" className="py-2 pe-3 text-start font-medium">{t(`h_${k}` as never)}</th>)}{cmp && <th scope="col" className="py-2 text-start font-medium">{dates.day(cmp.date)}</th>}</tr></thead>
          <tbody>{data.dimensions.map((d) => { const Icon = areaIcon(d); const g = gapState(d); return (
            <tr key={d.id} className="border-b border-line/70"><th scope="row" className="py-2.5 pe-3 text-start font-medium"><Link href={`/orbit/${d.id}`} className="flex items-center gap-2.5 hover:text-primary"><Icon size={16} aria-hidden />{name(d)}</Link></th>
              <td>{d.rating ?? "–"}</td><td>{d.desired ?? "–"}</td><td>{d.weight}</td><td><span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: GAP_COLOUR[g] }} aria-hidden />{t(`gap_${g}`)}</span></td>{cmp && <td>{cmp.ratings[d.id] ?? "–"}</td>}</tr>); })}</tbody>
        </table></div>
      </section>

      {(history?.points.length ?? 0) > 1 && <section className="mt-12"><h2 className="mb-1 font-display text-2xl">{t("over_time")}</h2><p className="mb-4 text-sm text-muted">{t("over_time_text")}</p><LineTrend data={history!.points.map((p) => ({ date: p.date, a: p.index }))} names={{ a: t("index") }} domain={[0, 100]} label={t("over_time")} /></section>}
      {rating && <RateDialog orbit={data} onClose={() => { setRating(false); if (rate) router.replace("/orbit"); }} onDone={(s) => { setSupport(s); setRating(false); if (rate) router.replace("/orbit"); }} />}
      <ManageDialog open={managing} onClose={() => setManaging(false)} dims={data.dimensions} />
    </>
  );
}

function RateDialog({ orbit, onClose, onDone }: { orbit: Orbit; onClose: () => void; onDone: (support: boolean) => void }) {
  const t = useTranslations("orbit");
  const o = useTranslations("onboarding");
  const c = useTranslations("common");
  const name = useDimensionName();
  const [r, setR] = useState(() => Object.fromEntries(orbit.dimensions.map((d) => [d.id, { rating: d.rating, desired: d.desired, weight: d.weight, reflection: "" }])));
  const [note, setNote] = useState("");
  const save = useSend<void, { support: boolean }>(() => ({ path: "/life/assessments", body: { note: note || null, ratings: orbit.dimensions.filter((d) => r[d.id].rating !== null).map((d) => ({ dimension_id: d.id, ...r[d.id], reflection: r[d.id].reflection || null })) } }), { done: t("rated"), onSuccess: (x) => onDone(x.support) });
  const n = Object.values(r).filter((x) => x.rating !== null).length;
  return (
    <Dialog open onClose={onClose} title={o("rate_title")} description={o("rate_hint")} wide>
      <ul className="divide-y divide-line">{orbit.dimensions.map((d) => { const x = r[d.id]; const set = (y: Partial<typeof x>) => setR({ ...r, [d.id]: { ...x, ...y } }); return (
        <li key={d.id} className="py-4"><h3 className="font-semibold">{name(d)}</h3>
          <div className="mt-1 grid gap-x-6 sm:grid-cols-3"><Slider label={o("now")} value={x.rating} onChange={(rating) => set({ rating, desired: x.desired ?? Math.min(10, rating + 2) })} /><Slider label={o("wanted")} value={x.desired} onChange={(desired) => set({ desired })} /><Slider label={o("importance")} min={0} value={x.weight} onChange={(weight) => set({ weight })} /></div>
          <details><summary className="inline-flex min-h-8 items-center text-xs font-semibold text-primary">{t("add_reflection")}</summary><Textarea aria-label={t("reflection_for", { area: name(d) })} rows={2} maxLength={4000} value={x.reflection} onChange={(e) => set({ reflection: e.target.value })} /></details></li>); })}</ul>
      <Field label={t("overall_note")}>{(p) => <Textarea {...p} rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <div className="sticky bottom-0 mt-5 flex gap-2 bg-surface py-3"><Button busy={save.isPending} disabled={!n} onClick={() => save.mutate()}>{t("save_ratings", { n })}</Button><Button variant="ghost" onClick={onClose}>{c("cancel")}</Button></div>
    </Dialog>
  );
}

function ManageDialog({ open, onClose, dims }: { open: boolean; onClose: () => void; dims: Dimension[] }) {
  const t = useTranslations("orbit");
  const name = useDimensionName();
  const { data: old } = useApi<Dimension[]>(open ? "/life/dimensions/archived" : null);
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [fresh, setFresh] = useState("");
  const patch = useSend<{ id: string; body: Record<string, unknown> }>((v) => ({ path: `/life/dimensions/${v.id}`, method: "PATCH", body: v.body }), { onSuccess: () => setEditing(null) });
  const add = useSend(() => ({ path: "/life/dimensions", body: { name: fresh.trim() } }), { onSuccess: () => setFresh("") });
  const del = useSend((id: string) => ({ path: `/life/dimensions/${id}`, method: "DELETE" }));
  return (
    <Dialog open={open} onClose={onClose} title={t("areas")} description={t("areas_hint")}>
      <ul className="divide-y divide-line">{dims.map((d) => (
        <li key={d.id} className="flex min-h-13 items-center gap-2 py-1.5 text-sm">
          {editing === d.id ? <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) patch.mutate({ id: d.id, body: { name: title.trim() } }); }}><Input autoFocus maxLength={80} aria-label={t("rename", { area: name(d) })} value={title} onChange={(e) => setTitle(e.target.value)} /><Button type="submit" size="sm">{t("save")}</Button></form>
            : <><span className="flex-1 font-medium">{name(d)}</span><IconButton label={t("rename", { area: name(d) })} onClick={() => { setEditing(d.id); setTitle(name(d)); }}><Pencil size={15} /></IconButton><IconButton label={t("put_away", { area: name(d) })} onClick={() => patch.mutate({ id: d.id, body: { archived: true } })}><Archive size={15} /></IconButton></>}
        </li>))}</ul>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (fresh.trim()) add.mutate(); }}><Input value={fresh} maxLength={80} aria-label={t("new_area")} placeholder={t("new_area")} onChange={(e) => setFresh(e.target.value)} /><Button type="submit" variant="soft" busy={add.isPending} disabled={!fresh.trim()}><Plus size={16} aria-hidden />{t("add")}</Button></form>
      {!!old?.length && <section className="mt-6"><h3 className="text-sm font-semibold">{t("away")}</h3><ul>{old.map((d) => <li key={d.id} className="flex items-center gap-2 py-1 text-sm"><span className="flex-1 text-muted">{name(d)}</span><Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: d.id, body: { archived: false } })}>{t("bring_back")}</Button><Confirm trigger={<Button size="sm" variant="ghost">{t("delete")}</Button>} title={t("delete_area", { area: name(d) })} text={t("delete_area_text")} action={t("delete")} onConfirm={() => del.mutate(d.id)} /></li>)}</ul></section>}
    </Dialog>
  );
}
