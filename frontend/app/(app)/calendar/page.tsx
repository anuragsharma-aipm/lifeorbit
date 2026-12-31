"use client";

import { ChevronLeft, ChevronRight, Hourglass } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { Button, cn, Confirm, Dialog, Failed, Field, IconButton, Input, LinkButton, Loading, PageHeader, Select, Switch } from "@/components/ui";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { CalEvent } from "@/lib/types";
import { addDays, localDay, mondayOf, useDates, useProfile, zoned } from "@/lib/use-names";

const CATS = ["general", "work", "family", "health", "learning", "finance", "date"] as const;
interface Task { id: string; title: string; date: string; scope: string; done_at: string | null }

export default function Calendar() {
  const { data: profile } = useProfile();
  return profile ? <Month today={profile.today} zone={profile.timezone} /> : <Loading className="min-h-96" />;
}

function Month({ today, zone }: { today: string; zone: string }) {
  const t = useTranslations("calendar");
  const text = useErrorText();
  const dates = useDates();
  const [month, setMonth] = useState(`${today.slice(0, 7)}-01`);
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState<Partial<CalEvent> | null>(null);
  const from = mondayOf(month);
  const step = (n: number) => { const d = new Date(`${month}T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); const m = d.toISOString().slice(0, 10); setMonth(m); setDay(m.slice(0, 7) === today.slice(0, 7) ? today : m); };
  const cells = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  const rows = cells[35].slice(0, 7) === month.slice(0, 7) ? cells : cells.slice(0, 35);
  const { data, error, refetch } = useApi<CalEvent[]>(`/events/range?start=${from}&end=${rows[rows.length - 1]}`);
  const { data: tasks } = useApi<Task[]>("/tasks");
  const span = (e: CalEvent) => { const a = localDay(e.starts_at, zone); if (!e.ends_at) return [a]; const last = localDay(new Date(Date.parse(e.ends_at) - 1).toISOString(), zone); const out = [a]; while (out[out.length - 1] < last && out.length < 60) out.push(addDays(out[out.length - 1], 1)); return out; };
  const on = new Map<string, CalEvent[]>();
  data?.forEach((e) => span(e).forEach((d) => on.set(d, [...(on.get(d) ?? []), e])));
  const due = (d: string) => (tasks ?? []).filter((x) => x.scope === "day" && x.date === d);
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")}><LinkButton variant="outline" href="/settings/integrations">{t("connect")}</LinkButton><Button onClick={() => setEditing({ category: "general" })}>{t("add")}</Button></PageHeader>
      {error && <Failed text={text(error)} retry={() => refetch()} />}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-2xl" aria-live="polite">{dates.month(month)}</h2><div className="flex"><IconButton label={t("prev")} onClick={() => step(-1)}><ChevronLeft size={18} className="rtl:rotate-180" /></IconButton><Button variant="ghost" size="sm" onClick={() => { setMonth(`${today.slice(0, 7)}-01`); setDay(today); }}>{t("today")}</Button><IconButton label={t("next")} onClick={() => step(1)}><ChevronRight size={18} className="rtl:rotate-180" /></IconButton></div></div>
          <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted" aria-hidden>{[0, 1, 2, 3, 4, 5, 6].map((d) => <span key={d} className="py-2">{dates.weekdayName(d)}</span>)}</div>
          <div className="grid grid-cols-7 overflow-hidden rounded-2xl border border-line">
            {rows.map((d, i) => { const list = on.get(d) ?? []; const tasksHere = due(d).length; return (
              <button key={d} onClick={() => setDay(d)} aria-pressed={d === day} aria-label={`${dates.long(d)}, ${t("count", { n: list.length + tasksHere })}`} className={cn("flex min-h-14 min-w-0 flex-col items-stretch gap-0.5 border-line bg-surface p-1 text-start md:min-h-24 md:p-1.5", i % 7 && "border-s", i > 6 && "border-t", d.slice(0, 7) !== month.slice(0, 7) && "bg-sunken text-muted", d === day && "inset-ring-2 inset-ring-primary")}>
                <span className={cn("grid size-6 place-items-center self-center rounded-full text-xs font-semibold md:self-start", d === today && "bg-primary text-primary-ink")}>{Number(d.slice(8))}</span>
                <span className="hidden flex-col gap-0.5 md:flex">{list.slice(0, 2).map((e) => <span key={e.id} className="truncate rounded bg-primary-soft px-1 text-[0.68rem] text-ink">{e.title}</span>)}{list.length > 2 && <span className="text-[0.65rem] text-muted">{t("more", { n: list.length - 2 })}</span>}</span>
                <span className="flex justify-center gap-0.5 md:hidden">{list.slice(0, 3).map((e) => <span key={e.id} className="size-1.5 rounded-full bg-primary" />)}</span>
              </button>); })}
          </div>
        </section>
        <section aria-live="polite"><h2 className="mb-3 font-semibold">{dates.long(day)}</h2>
          <ul className="space-y-2">{(on.get(day) ?? []).map((e) => <li key={e.id}><button onClick={() => setEditing(e)} className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-start text-sm hover:border-primary/50"><span className="flex items-center gap-1.5 font-medium">{e.countdown && <Hourglass size={13} className="text-gold" aria-label={t("countdown")} />}{e.title}</span><span className="text-xs text-muted">{e.all_day ? t("all_day") : `${dates.time(e.starts_at)}${e.ends_at ? ` – ${dates.time(e.ends_at)}` : ""}`} · {t(`c_${e.category}` as never)}{e.location ? ` · ${e.location}` : ""}</span></button></li>)}
            {due(day).map((x) => <li key={x.id} className={cn("rounded-xl px-3.5 py-2 text-sm", x.done_at && "text-muted line-through")}>{x.title}</li>)}</ul>
          {!on.get(day)?.length && !due(day).length && <p className="text-sm text-muted">{t("free")}</p>}
          <Button className="mt-4" size="sm" variant="soft" onClick={() => setEditing({ category: "general" })}>{t("add_here")}</Button></section>
      </div>
      {editing && <EventForm e={editing} day={day} zone={zone} onClose={() => setEditing(null)} />}
    </>
  );
}

function EventForm({ e, day, zone, onClose }: { e: Partial<CalEvent>; day: string; zone: string; onClose: () => void }) {
  const t = useTranslations("calendar");
  const c = useTranslations("common");
  const clock = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  const [f, setF] = useState({ title: e.title ?? "", date: e.starts_at ? localDay(e.starts_at, zone) : day, start: e.starts_at && !e.all_day ? clock(e.starts_at) : "09:00", end: e.ends_at && !e.all_day ? clock(e.ends_at) : "", all_day: e.all_day ?? false, category: e.category ?? "general", location: e.location ?? "", outdoor: e.outdoor ?? false, countdown: e.countdown ?? false });
  const set = (x: Partial<typeof f>) => setF((o) => ({ ...o, ...x }));
  const fixed = !!e.subscription_id;
  const body = () => {
    if (fixed) return { outdoor: f.outdoor, countdown: f.countdown };
    const starts_at = zoned(f.date, f.all_day ? "00:00" : f.start, zone);
    // An end that is earlier on the clock means the next day.
    const ends_at = f.all_day ? zoned(addDays(f.date, 1), "00:00", zone) : f.end ? zoned(f.end <= f.start ? addDays(f.date, 1) : f.date, f.end, zone) : null;
    return { title: f.title.trim(), starts_at, ends_at, all_day: f.all_day, category: f.category, location: f.location, outdoor: f.outdoor, countdown: f.countdown };
  };
  const save = useSend(() => ({ path: e.id ? `/events/${e.id}` : "/events", method: e.id ? "PATCH" : "POST", body: body() }), { done: c("saved"), onSuccess: onClose });
  const remove = useSend(() => ({ path: `/events/${e.id}`, method: "DELETE" }), { onSuccess: onClose });
  return (
    <Dialog open onClose={onClose} title={t(e.id ? "edit" : "add")} description={fixed ? t("read_only") : undefined}>
      <form className="space-y-4" onSubmit={(x) => { x.preventDefault(); save.mutate(); }}>
        <Field label={c("title")}>{(p) => <Input {...p} required maxLength={300} disabled={fixed} value={f.title} onChange={(x) => set({ title: x.target.value })} />}</Field>
        <div className="grid gap-4 sm:grid-cols-3"><Field label={c("date")}>{(p) => <Input {...p} type="date" required disabled={fixed} value={f.date} onChange={(x) => set({ date: x.target.value })} />}</Field>{!f.all_day && <><Field label={t("starts")}>{(p) => <Input {...p} type="time" required disabled={fixed} value={f.start} onChange={(x) => set({ start: x.target.value })} />}</Field><Field label={t("ends")}>{(p) => <Input {...p} type="time" disabled={fixed} value={f.end} onChange={(x) => set({ end: x.target.value })} />}</Field></>}</div>
        <div className="grid gap-4 sm:grid-cols-2"><Field label={t("category")}>{(p) => <Select {...p} disabled={fixed} value={f.category} onChange={(x) => set({ category: x.target.value })}>{CATS.map((k) => <option key={k} value={k}>{t(`c_${k}`)}</option>)}</Select>}</Field><Field label={t("location")}>{(p) => <Input {...p} maxLength={200} disabled={fixed} value={f.location} onChange={(x) => set({ location: x.target.value })} />}</Field></div>
        <div><Switch label={t("all_day")} disabled={fixed} checked={f.all_day} onChange={(all_day) => set({ all_day })} /><Switch label={t("countdown")} hint={t("countdown_hint")} checked={f.countdown} onChange={(countdown) => set({ countdown })} /><Switch label={t("outdoor")} hint={t("outdoor_hint")} checked={f.outdoor} onChange={(outdoor) => set({ outdoor })} /></div>
        <div className="flex gap-2"><Button type="submit" busy={save.isPending}>{c("save")}</Button><Button variant="ghost" onClick={onClose}>{c("cancel")}</Button>{e.id && !fixed && <Confirm trigger={<Button variant="ghost" className="ms-auto">{c("delete")}</Button>} title={c("delete_sure")} text={c("delete_text", { name: f.title })} action={c("delete")} onConfirm={() => remove.mutate()} />}</div>
      </form>
    </Dialog>
  );
}
