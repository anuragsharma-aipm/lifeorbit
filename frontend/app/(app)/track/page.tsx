"use client";

import { Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useTranslations } from "use-intl";
import { DimensionSelect } from "@/components/shared";
import { Badge, Bar, Button, Card, CardTitle, Chips, Field, IconButton, Input, Loading, PageHeader, Select, TabPanel, Tabs } from "@/components/ui";
import { useMoney } from "@/components/widgets";
import { useApi, useSend } from "@/lib/api";
import type { Money as MoneyMonth } from "@/lib/types";
import { num, useDates, useDimensionName, useOrbit, useProfile } from "@/lib/use-names";

const KINDS = ["exercise", "learning", "reading", "work", "family", "social", "rest", "hobby", "service", "other"] as const;
const CATS = ["housing", "food", "transport", "bills", "health", "learning", "family", "leisure", "giving", "savings", "salary", "other"] as const;

export default function Page() {
  return <Suspense fallback={<Loading />}><Track /></Suspense>;
}

function Track() {
  const t = useTranslations("track");
  const first = useSearchParams().get("tab");
  const { data: profile } = useProfile();
  const [tab, setTab] = useState(["money", "learning"].includes(first ?? "") ? first! : "time");
  if (!profile) return <Loading />;
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")} />
      <Tabs value={tab} onChange={setTab} tabs={["time", "learning", "money"].map((k) => ({ value: k, label: t(`tab_${k}` as never) }))}>
        <TabPanel value="time"><Time today={profile.today} /></TabPanel><TabPanel value="learning"><Learning /></TabPanel><TabPanel value="money"><Money today={profile.today} /></TabPanel>
      </Tabs>
    </>
  );
}

interface Activity { id: string; kind: string; title: string; date: string; hour: number | null; minutes: number; distance_km: number | null; dimension_id: string | null }
function Time({ today }: { today: string }) {
  const t = useTranslations("track");
  const c = useTranslations("common");
  const k = useTranslations("kinds");
  const dates = useDates();
  const name = useDimensionName();
  const { data: orbit } = useOrbit();
  const { data } = useApi<Activity[]>("/activities");
  const [f, setF] = useState({ kind: "exercise", title: "", minutes: "30", date: today, time: "", distance: "", dimension_id: null as string | null });
  const add = useSend(() => ({ path: "/activities", body: { kind: f.kind, title: f.title, minutes: Number(f.minutes), date: f.date, hour: f.time ? Number(f.time.slice(0, 2)) : null, distance_km: num(f.distance), dimension_id: f.dimension_id } }), { done: t("logged"), onSuccess: () => setF({ ...f, title: "", distance: "" }) });
  const del = useSend((id: string) => ({ path: `/activities/${id}`, method: "DELETE" }));
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card><form className="space-y-5" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Chips label={t("what")} value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={KINDS.map((x) => ({ value: x as string, label: k(x) }))} />
        <div className="grid grid-cols-2 gap-4"><Field label={t("minutes")}>{(p) => <Input {...p} type="number" required min={1} max={1440} value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} />}</Field><Field label={c("date")}>{(p) => <Input {...p} type="date" required max={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field>
          <Field label={t("time")}>{(p) => <Input {...p} type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} />}</Field>{f.kind === "exercise" && <Field label={t("distance")}>{(p) => <Input {...p} type="number" min={0} step="0.1" value={f.distance} onChange={(e) => setF({ ...f, distance: e.target.value })} />}</Field>}</div>
        <Field label={t("title_optional")}>{(p) => <Input {...p} maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label={t("area")} hint={t("area_hint")}>{(p) => <DimensionSelect id={p.id} value={f.dimension_id} onChange={(dimension_id) => setF({ ...f, dimension_id })} />}</Field>
        <Button type="submit" busy={add.isPending}>{t("log")}</Button></form></Card>
      <section><h2 className="mb-2 font-semibold">{t("recent")}</h2>{data?.length === 0 && <p className="text-sm text-muted">{t("nothing")}</p>}
        <ul className="divide-y divide-line">{data?.slice(0, 25).map((a) => { const area = orbit?.dimensions.find((d) => d.id === a.dimension_id); return <li key={a.id} className="flex items-center gap-3 py-2 text-sm"><span className="w-14 shrink-0 text-muted">{dates.day(a.date)}</span><span className="min-w-0 flex-1"><span className="font-medium">{a.title || k(a.kind as never)}</span><span className="block text-xs text-muted">{c("minutes", { n: a.minutes })}{a.distance_km ? ` · ${t("km", { n: a.distance_km })}` : ""}{area ? ` · ${name(area)}` : ""}</span></span><IconButton label={t("delete_named", { name: a.title || k(a.kind as never) })} onClick={() => del.mutate(a.id)}><Trash2 size={15} /></IconButton></li>; })}</ul></section>
    </div>
  );
}

interface Item { id: string; kind: string; title: string; author: string; status: string; progress: number; total: number | null; finished_on: string | null }
function Learning() {
  const t = useTranslations("track");
  const c = useTranslations("common");
  const { data } = useApi<Item[]>("/learning");
  const [f, setF] = useState({ kind: "book", title: "", author: "", total: "", status: "active" });
  const add = useSend(() => ({ path: "/learning", body: { ...f, title: f.title.trim(), total: num(f.total) } }), { done: c("saved"), onSuccess: () => setF({ ...f, title: "", author: "", total: "" }) });
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Card><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Chips label={t("type")} value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={[{ value: "book", label: t("book") }, { value: "course", label: t("course") }]} />
        <Field label={c("title")}>{(p) => <Input {...p} required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label={t(f.kind === "book" ? "author" : "teacher")}>{(p) => <Input {...p} maxLength={160} value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />}</Field>
        <div className="grid grid-cols-2 gap-4"><Field label={t(f.kind === "book" ? "pages" : "lessons")}>{(p) => <Input {...p} type="number" min={1} value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} />}</Field><Field label={c("status")}>{(p) => <Select {...p} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{["planned", "active", "finished"].map((x) => <option key={x} value={x}>{t(`ls_${x}` as never)}</option>)}</Select>}</Field></div>
        <Button type="submit" busy={add.isPending}>{c("add")}</Button></form></Card>
      <ul className="divide-y divide-line">{data?.length === 0 && <li className="text-sm text-muted">{t("nothing")}</li>}{[...(data ?? [])].sort((a, b) => Number(b.status === "active") - Number(a.status === "active")).map((x) => <LearnRow key={`${x.id}${x.progress}${x.status}`} x={x} />)}</ul>
    </div>
  );
}
function LearnRow({ x }: { x: Item }) {
  const t = useTranslations("track");
  const c = useTranslations("common");
  const [v, setV] = useState(String(x.progress));
  const patch = useSend<Record<string, unknown>>((body) => ({ path: `/learning/${x.id}`, method: "PATCH", body }));
  const del = useSend(() => ({ path: `/learning/${x.id}`, method: "DELETE" }));
  return (
    <li className="py-4 text-sm"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-medium">{x.title}</p><p className="text-muted">{x.author}</p></div><Badge tone={x.status === "finished" ? "good" : "plain"}>{t(`ls_${x.status}` as never)}</Badge></div>
      {x.total && <div className="mt-2"><Bar percent={Math.min(100, (x.progress / x.total) * 100)} label={x.title} /></div>}
      <div className="mt-2 flex flex-wrap items-center gap-2">{x.status === "active" && <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); patch.mutate({ progress: Number(v), ...(x.total && Number(v) >= x.total ? { status: "finished" } : {}) }); }}><Input className="w-24" type="number" min={0} aria-label={t("progress_for", { name: x.title })} value={v} onChange={(e) => setV(e.target.value)} />{x.total && <span className="text-muted">{t("of_total", { n: x.total })}</span>}<Button type="submit" size="sm" variant="soft">{c("save")}</Button></form>}
        {x.status !== "active" && <Button size="sm" variant="ghost" onClick={() => patch.mutate({ status: "active" })}>{t("start")}</Button>}{x.status === "active" && <Button size="sm" variant="ghost" onClick={() => patch.mutate({ status: "finished", ...(x.total ? { progress: x.total } : {}) })}>{t("finish")}</Button>}{x.status === "active" && <Button size="sm" variant="ghost" onClick={() => patch.mutate({ status: "stopped" })}>{t("stop")}</Button>}<IconButton label={t("delete_named", { name: x.title })} onClick={() => del.mutate()}><Trash2 size={15} /></IconButton></div></li>
  );
}

interface Tx { id: string; date: string; kind: string; amount: number; category: string; note: string }
function Money({ today }: { today: string }) {
  const t = useTranslations("track");
  const c = useTranslations("common");
  const cat = useTranslations("money");
  const dates = useDates();
  const { data } = useApi<Tx[]>("/transactions");
  const { data: month } = useApi<MoneyMonth>("/money/month");
  const { data: budgets } = useApi<{ id: string; category: string; monthly_limit: number }[]>("/budgets");
  const money = useMoney(month?.currency ?? "GBP");
  const [f, setF] = useState({ kind: "expense", amount: "", category: "food", date: today, note: "" });
  const [b, setB] = useState({ category: "food", limit: "" });
  const add = useSend(() => ({ path: "/transactions", body: { ...f, amount: Number(f.amount) } }), { done: t("logged"), onSuccess: () => setF({ ...f, amount: "", note: "" }) });
  const addB = useSend(() => ({ path: "/budgets", body: { category: b.category, monthly_limit: Number(b.limit) } }), { done: c("saved"), onSuccess: () => setB({ ...b, limit: "" }) });
  const del = useSend((path: string) => ({ path, method: "DELETE" }));
  const cats = (id: string, value: string, on: (v: string) => void) => <Select id={id} value={value} onChange={(e) => on(e.target.value)}>{CATS.map((x) => <option key={x} value={x}>{cat(x)}</option>)}</Select>;
  return (
    <div className="grid items-start gap-8 lg:grid-cols-2">
      <div className="space-y-5">
        <Card><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <Chips label={t("type")} value={f.kind} onChange={(kind) => setF({ ...f, kind, category: kind === "income" ? "salary" : "food" })} options={[{ value: "expense", label: t("expense") }, { value: "income", label: t("income") }]} />
          <div className="grid grid-cols-2 gap-4"><Field label={t("amount", { currency: month?.currency ?? "" })}>{(p) => <Input {...p} type="number" inputMode="decimal" required min={0.01} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />}</Field><Field label={t("category")}>{(p) => cats(p.id, f.category, (category) => setF({ ...f, category }))}</Field><Field label={c("date")}>{(p) => <Input {...p} type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field><Field label={c("note")}>{(p) => <Input {...p} maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}</Field></div>
          <Button type="submit" busy={add.isPending}>{t("log")}</Button></form></Card>
        <Card><CardTitle>{t("budgets")}</CardTitle><ul className="space-y-3">{month?.budgets.map((x) => { const row = budgets?.find((y) => y.category === x.category); return <li key={x.category} className="text-sm"><span className="mb-1 flex items-center justify-between gap-2"><span>{cat(x.category as never)}</span><span className="flex items-center text-muted">{t("of_budget", { spent: money(x.spent), limit: money(x.limit) })}{row && <IconButton label={t("delete_named", { name: cat(x.category as never) })} onClick={() => del.mutate(`/budgets/${row.id}`)}><Trash2 size={14} /></IconButton>}</span></span><Bar percent={Math.min(100, (x.spent / x.limit) * 100)} label={cat(x.category as never)} /></li>; })}</ul>
          <form className="mt-4 grid grid-cols-[1fr_1fr_auto] items-end gap-2" onSubmit={(e) => { e.preventDefault(); addB.mutate(); }}><Field label={t("category")}>{(p) => cats(p.id, b.category, (category) => setB({ ...b, category }))}</Field><Field label={t("limit")}>{(p) => <Input {...p} type="number" required min={1} step="any" value={b.limit} onChange={(e) => setB({ ...b, limit: e.target.value })} />}</Field><Button type="submit" variant="soft">{c("save")}</Button></form></Card>
      </div>
      <section><p className="mb-4 text-sm text-muted">{t("not_advice")}</p>{month && <p className="mb-3 text-sm">{t("month_line", { spent: money(month.spent), income: money(month.income) })}</p>}{data?.length === 0 && <p className="text-sm text-muted">{t("nothing")}</p>}
        <ul className="divide-y divide-line">{data?.slice(0, 40).map((x) => <li key={x.id} className="flex items-center gap-3 py-2 text-sm"><span className="w-14 shrink-0 text-muted">{dates.day(x.date)}</span><span className="min-w-0 flex-1 font-medium">{x.note || cat(x.category as never)}<span className="block text-xs font-normal text-muted">{cat(x.category as never)}</span></span><span className="font-semibold">{x.kind === "income" ? "+" : "−"}{money(x.amount)}</span><IconButton label={t("delete_named", { name: x.note || cat(x.category as never) })} onClick={() => del.mutate(`/transactions/${x.id}`)}><Trash2 size={15} /></IconButton></li>)}</ul></section>
    </div>
  );
}
