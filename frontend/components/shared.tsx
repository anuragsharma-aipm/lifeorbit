"use client";

import { Check, Lightbulb, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { useSend } from "@/lib/api";
import type { Suggestion, Task } from "@/lib/types";
import { useDates, useDimensionName, useOrbit } from "@/lib/use-names";
import { Badge, Button, cn, IconButton, Input, LinkButton, Select } from "./ui";

export function DimensionSelect({ value, onChange, id }: { value: string | null; onChange: (v: string | null) => void; id?: string }) {
  const { data } = useOrbit();
  const name = useDimensionName();
  const t = useTranslations("common");
  return (
    <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{t("no_area")}</option>
      {data?.dimensions.map((d) => <option key={d.id} value={d.id}>{name(d)}</option>)}
    </Select>
  );
}

export function CheckCircle({ on, label, onClick, busy }: { on: boolean; label: string; onClick: () => void; busy?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} disabled={busy} onClick={onClick} className="-m-2 grid size-11 shrink-0 place-items-center">
      <span className={cn("grid size-6 place-items-center rounded-full border-2 transition-colors", on ? "border-(--good) bg-(--good) text-surface" : "border-muted/60 hover:border-primary")}>{on && <Check size={14} strokeWidth={3} />}</span>
    </button>
  );
}

export function TaskRow({ task, today, children }: { task: Task; today: string; children?: ReactNode }) {
  const t = useTranslations("daily");
  const dates = useDates();
  const toggle = useSend((done: boolean) => ({ path: `/tasks/${task.id}/done?done=${done}` }));
  const move = useSend(() => ({ path: `/tasks/${task.id}/tomorrow` }), { done: t(task.scope === "week" ? "moved_week" : "moved") });
  return (
    <li className="flex items-center gap-3 py-1.5">
      <CheckCircle on={!!task.done_at} label={task.title} busy={toggle.isPending} onClick={() => toggle.mutate(!task.done_at)} />
      <span className={cn("min-w-0 flex-1 text-sm", task.done_at && "text-muted line-through")}>{task.title}
        {task.scope === "day" && task.date < today && !task.done_at && <span className="ms-2 text-xs text-muted">{t("from", { date: dates.day(task.date) })}</span>}
      </span>
      {children}
      {!task.done_at && <Button variant="ghost" size="sm" onClick={() => move.mutate()} disabled={move.isPending}>{t(task.scope === "week" ? "next_week" : "tomorrow")}</Button>}
    </li>
  );
}

export function AddTask({ date, scope = "day", top = false, placeholder }: { date: string; scope?: "day" | "week"; top?: boolean; placeholder?: string }) {
  const t = useTranslations("daily");
  const [title, setTitle] = useState("");
  const add = useSend(() => ({ path: "/tasks", body: { title: title.trim(), date, scope, top } }), { onSuccess: () => setTitle("") });
  return (
    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) add.mutate(); }}>
      <Input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-label={placeholder ?? t("add_task")} placeholder={placeholder ?? t("add_task")} />
      <Button type="submit" variant="soft" busy={add.isPending} disabled={!title.trim()}>{t("add")}</Button>
    </form>
  );
}

const FACE = ["😞", "😕", "😐", "🙂", "😊"];
export function ScaleFive({ kind, value, onChange }: { kind: "mood" | "energy"; value: number | null | undefined; onChange: (v: number) => void }) {
  const t = useTranslations("daily");
  return (
    <div role="radiogroup" aria-label={t(kind)} className="grid grid-cols-5 gap-2">
      {[1, 2, 3, 4, 5].map((v) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} aria-label={t(`${kind}_${v}` as never)} title={t(`${kind}_${v}` as never)} onClick={() => onChange(v)}
          className={cn("flex min-h-12 items-center justify-center rounded-xl border transition-colors", value === v ? "border-primary bg-primary-soft" : "border-line hover:bg-sunken")}>
          {kind === "mood" ? <span className="text-xl" aria-hidden>{FACE[v - 1]}</span> : (
            <span className="flex items-end gap-0.5" aria-hidden>{[1, 2, 3, 4, 5].map((b) => <span key={b} className={cn("w-1.5 rounded-sm", b <= v ? "bg-primary" : "bg-line")} style={{ height: 4 + b * 3 }} />)}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** The sentence, the evidence behind it, what kind of claim it is, and a free choice. */
export function SuggestionCard({ s, compact }: { s: Suggestion; compact?: boolean }) {
  const t = useTranslations("insight");
  const area = useTranslations("dimensions");
  const f = useFormatter();
  const dates = useDates();
  const router = useRouter();
  const say = (v: unknown): string | number => {
    if (v && typeof v === "object" && "key" in v) { const d = v as { key: string | null; name: string }; return d.name || (d.key ? area(d.key as never) : ""); }
    if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) return dates.full(v);
    if (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v)) return dates.moment(v);
    return typeof v === "number" || typeof v === "string" ? v : String(v ?? "");
  };
  const params = Object.fromEntries(Object.entries({ ...s.evidence, ...s.params }).filter(([, v]) => !Array.isArray(v)).map(([k, v]) => [k, say(v)]));
  if (s.key === "best_time") params.part = t(`part_${s.params.part}` as never);
  if (s.key === "rain") params.drier = (s.params.drier as string) ?? "none";
  const goals = s.evidence.goals as { title: string; hours: number }[] | undefined;
  const days = s.evidence.dates as string[] | undefined;
  const decide = useSend((decision: string) => ({ path: "/insights/decide", body: { signature: s.signature, decision } }), {});
  return (
    <article className={cn("rounded-xl bg-sunken p-4", compact && "p-3.5")}>
      <div className="flex gap-3">
        <Lightbulb size={18} className="mt-0.5 shrink-0 text-gold" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{t(`${s.key}_text` as never, params as never)}</p>
          <details className="mt-1.5 text-sm text-muted">
            <summary className="inline-flex min-h-8 items-center text-xs font-semibold text-primary">{t("why")}</summary>
            <div className="mt-1 space-y-1.5 pb-1">
              <p>{t(`${s.key}_why` as never, params as never)}</p>
              {goals && <ul className="list-disc ps-5">{goals.map((g) => <li key={g.title}>{g.title}: {t("hours", { n: g.hours })}</li>)}</ul>}
              {days && <p>{f.list(days.map(dates.day))}</p>}
              <Badge>{t(`basis_${s.basis}` as never)}</Badge>
            </div>
          </details>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {s.apply && <Button size="sm" variant="soft" busy={decide.isPending} onClick={() => decide.mutate("accepted")}>{t(`${s.key}_accept` as never)}</Button>}
            <LinkButton size="sm" variant={s.apply ? "ghost" : "soft"} href={s.href} onClick={(e) => { e.preventDefault(); if (!s.apply) decide.mutate("accepted"); router.push(s.href); }}>{t("change")}</LinkButton>
            <Button size="sm" variant="ghost" onClick={() => decide.mutate("rejected")}>{t("no")}</Button>
          </div>
        </div>
        <IconButton label={t("dismiss")} className="-m-1.5" onClick={() => decide.mutate("dismissed")}><X size={16} /></IconButton>
      </div>
    </article>
  );
}

export const TextLink = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="inline-flex min-h-8 items-center text-sm font-semibold text-primary hover:underline">{children}</Link>;
