"use client";

import { MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { HabitForm } from "@/components/habit-form";
import { Badge, Button, cn, Dialog, Failed, Field, IconButton, Input, Loading, Menu, MenuItem, PageHeader, Ring } from "@/components/ui";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { Habit } from "@/lib/types";
import { useDates, useDimensionName, useOrbit, useProfile } from "@/lib/use-names";

const LOOK: Record<string, string> = {
  done: "bg-(--s1)", small: "bg-(--s1) opacity-55", missed: "border-2 border-muted/70", rest: "bg-violet/30", open: "border border-dashed border-muted", unknown: "bg-sunken", paused: "bg-line",
};

export default function Habits() {
  const t = useTranslations("habits");
  const text = useErrorText();
  const { data, error, refetch } = useApi<Habit[]>("/habits/overview?days=28");
  const [adding, setAdding] = useState(false);
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!data) return <Loading className="min-h-96" />;
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")}><Button onClick={() => setAdding(true)}>{t("new")}</Button></PageHeader>
      {!data.length ? <section className="max-w-xl"><p className="font-display text-2xl">{t("empty_title")}</p><p className="mt-3 text-muted">{t("empty_text")}</p><Button size="lg" className="mt-6" onClick={() => setAdding(true)}>{t("new")}</Button></section> : (
        <>
          <ul className="divide-y divide-line border-y border-line">{data.map((h) => <Row key={h.id} h={h} />)}</ul>
          <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted" aria-label={t("key")}>{["done", "small", "missed", "rest", "unknown", "paused"].map((k) => <li key={k} className="flex items-center gap-1.5"><span className={cn("size-3.5 rounded", LOOK[k])} />{t(`s_${k}` as never)}</li>)}</ul>
          <details className="mt-5 text-sm"><summary className="inline-flex min-h-9 items-center font-semibold text-primary">{t("how")}</summary><p className="mt-1 max-w-2xl text-muted">{t("how_text")}</p></details>
        </>)}
      {adding && <HabitForm onClose={() => setAdding(false)} />}
    </>
  );
}

function Row({ h }: { h: Habit }) {
  const t = useTranslations("habits");
  const c = useTranslations("common");
  const dates = useDates();
  const name = useDimensionName();
  const { data: orbit } = useOrbit();
  const { data: profile } = useProfile();
  const [day, setDay] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"edit" | "pause" | "delete" | null>(null);
  const [until, setUntil] = useState("");
  const log = useSend<{ date: string; status: string | null }>((body) => ({ path: `/habits/${h.id}/log`, method: "PUT", body }), { onSuccess: () => setDay(null) });
  const pause = useSend(() => ({ path: `/habits/${h.id}/pause`, body: { until: until || null } }), { onSuccess: () => setDialog(null) });
  const resume = useSend(() => ({ path: `/habits/${h.id}/resume` }));
  const archive = useSend(() => ({ path: `/habits/${h.id}`, method: "PATCH", body: { archived: true } }), { done: t("archived") });
  const remove = useSend(() => ({ path: `/habits/${h.id}`, method: "DELETE" }), { onSuccess: () => setDialog(null) });
  const today = profile?.today ?? "";
  const area = orbit?.dimensions.find((d) => d.id === h.dimension_id);
  const done = h.today === "done" || h.today === "small";
  return (
    <li className="grid gap-4 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div className="flex min-w-0 items-start gap-4">
        <Ring percent={h.consistency} size={54} label={t("ring", { title: h.title, n: h.consistency ?? 0 })}><span className="text-xs">{h.consistency === null ? "–" : Math.round(h.consistency)}</span></Ring>
        <div className="min-w-0">
          <h2 className="font-semibold">{h.title} {h.paused && <Badge>{h.paused_until ? t("paused_until", { date: dates.day(h.paused_until) }) : t("s_paused")}</Badge>}</h2>
          <p className="text-sm text-muted">{[h.cue, h.schedule === "weekly" ? t("week_count", { a: h.done_this_week, b: h.times_per_week }) : h.days.length === 7 ? t("every_day") : h.days.map((d) => dates.weekdayName(d)).join(", "), area ? name(area) : ""].filter(Boolean).join(" · ")}</p>
          {h.minimum && <p className="text-sm text-muted">{t("smallest", { text: h.minimum })}</p>}
          <p className="mt-0.5 text-xs text-muted">{h.eligible ? t("x_of_y", { a: h.completed, b: h.eligible }) : t("too_early")}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 md:justify-end">
        {!h.paused && <Button size="sm" variant={done ? "soft" : "primary"} onClick={() => log.mutate({ date: today, status: done ? null : "done" })}>{t(done ? "done_today" : "mark_done")}</Button>}
        {!h.paused && !h.today && h.minimum && <Button size="sm" variant="outline" onClick={() => log.mutate({ date: today, status: "small" })}>{t("small_version")}</Button>}
        {h.paused && <Button size="sm" variant="soft" onClick={() => resume.mutate()}>{t("resume")}</Button>}
        <Menu trigger={<IconButton label={t("more_for", { title: h.title })}><MoreHorizontal size={18} /></IconButton>}>
          <MenuItem onSelect={() => setDialog("edit")}>{c("edit")}</MenuItem>{!h.paused && <MenuItem onSelect={() => log.mutate({ date: today, status: "rest" })}>{t("rest_today")}</MenuItem>}{!h.paused && <MenuItem onSelect={() => setDialog("pause")}>{t("pause")}</MenuItem>}<MenuItem onSelect={() => archive.mutate()}>{t("archive")}</MenuItem><MenuItem onSelect={() => setDialog("delete")}>{c("delete")}</MenuItem>
        </Menu>
      </div>
      <div className="flex flex-wrap gap-1 md:col-span-2" role="group" aria-label={t("last_days")}>
        {h.days_log.slice(-28).map((d) => <button key={d.date} onClick={() => setDay(d.date)} title={`${dates.day(d.date)}: ${t(`s_${d.status}` as never)}`} aria-label={`${dates.long(d.date)}: ${t(`s_${d.status}` as never)}`} className="grid size-7 place-items-center md:size-6"><span className={cn("size-5 rounded md:size-[1.1rem]", LOOK[d.status])} /></button>)}
      </div>
      <Dialog open={!!day} onClose={() => setDay(null)} title={h.title} description={day ? dates.long(day) : ""}><div className="grid gap-2">{(["done", "small", "missed", "rest"] as const).map((s) => <Button key={s} variant="outline" className="justify-start" onClick={() => log.mutate({ date: day!, status: s })}><span className={cn("size-4 rounded", LOOK[s])} aria-hidden />{t(`s_${s}`)}</Button>)}<Button variant="ghost" onClick={() => log.mutate({ date: day!, status: null })}>{t("clear")}</Button></div></Dialog>
      <Dialog open={dialog === "pause"} onClose={() => setDialog(null)} title={t("pause")} description={t("pause_text")}><Field label={t("until")}>{(p) => <Input {...p} type="date" min={today} value={until} onChange={(e) => setUntil(e.target.value)} />}</Field><Button className="mt-4" onClick={() => pause.mutate()}>{t("pause")}</Button></Dialog>
      <Dialog open={dialog === "delete"} onClose={() => setDialog(null)} title={c("delete_sure")} description={c("delete_text", { name: h.title })}><Button variant="danger" onClick={() => remove.mutate()}>{c("delete")}</Button></Dialog>
      {dialog === "edit" && <HabitForm habit={h} onClose={() => setDialog(null)} />}
    </li>
  );
}
