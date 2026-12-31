"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import type { Goal } from "@/lib/types";
import { num } from "@/lib/use-names";
import { DimensionSelect } from "./shared";
import { Button, Chips, Dialog, Field, Input, Select, Textarea } from "./ui";

export const LEVELS = ["purpose", "vision", "annual", "quarterly", "monthly", "weekly"] as const;
const KINDS = ["numeric", "binary", "milestone", "maintenance", "direction"] as const;

export function GoalForm({ goal, dimension, onClose }: { goal?: Goal; dimension?: string; onClose: () => void }) {
  const t = useTranslations("goals");
  const c = useTranslations("common");
  const { data: all } = useApi<Goal[]>("/goals");
  const n = (v: number | null | undefined) => v?.toString() ?? "";
  const [f, setF] = useState({
    title: goal?.title ?? "", level: goal?.level ?? "quarterly", parent_id: goal?.parent_id ?? "", dimension_id: goal?.dimension_id ?? dimension ?? null, motivation: goal?.motivation ?? "",
    kind: goal?.kind ?? "binary", baseline: n(goal?.baseline), target: n(goal?.target), unit: goal?.unit ?? "", maintain: goal?.maintain ?? "at_least", measurement: goal?.measurement ?? "",
    start_date: goal?.start_date ?? "", target_date: goal?.target_date ?? "", resources: goal?.resources ?? "", weekly_hours: n(goal?.weekly_hours), dependencies: goal?.dependencies ?? [], obstacles: goal?.obstacles ?? "",
    minimum_action: goal?.minimum_action ?? "", review_frequency: goal?.review_frequency ?? "weekly", recovery_plan: goal?.recovery_plan ?? "",
  });
  const set = (x: Partial<typeof f>) => setF((old) => ({ ...old, ...x }));
  const save = useSend(() => ({
    path: goal ? `/goals/${goal.id}` : "/goals", method: goal ? "PATCH" : "POST",
    body: { ...f, title: f.title.trim(), parent_id: f.parent_id || null, baseline: num(f.baseline), target: num(f.target), weekly_hours: num(f.weekly_hours), start_date: f.start_date || null, target_date: f.target_date || null },
  }), { done: t(goal ? "saved" : "created"), onSuccess: onClose });
  const others = (all ?? []).filter((g) => g.id !== goal?.id && !["archived"].includes(g.status));
  const broader = others.filter((g) => LEVELS.indexOf(g.level as never) < LEVELS.indexOf(f.level as never));
  const long = (k: "motivation" | "obstacles" | "recovery_plan" | "minimum_action" | "resources" | "measurement") => <Field key={k} label={t(k)} hint={t(`${k}_hint`)}>{(p) => <Textarea {...p} rows={2} maxLength={1000} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} />}</Field>;
  return (
    <Dialog open onClose={onClose} title={t(goal ? "edit_title" : "new_title")} description={goal ? undefined : t("new_hint")} wide>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label={t("f_title")}>{(p) => <Input {...p} required maxLength={200} value={f.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
        {long("motivation")}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("area")}>{(p) => <DimensionSelect id={p.id} value={f.dimension_id} onChange={(dimension_id) => set({ dimension_id })} />}</Field>
          <Field label={t("level")}>{(p) => <Select {...p} value={f.level} onChange={(e) => set({ level: e.target.value, parent_id: "" })}>{LEVELS.map((k) => <option key={k} value={k}>{t(`l_${k}`)}</option>)}</Select>}</Field>
          <Field label={t("target_date")}>{(p) => <Input {...p} type="date" min={f.start_date || undefined} value={f.target_date} onChange={(e) => set({ target_date: e.target.value })} />}</Field>
          <Field label={t("weekly_hours")}>{(p) => <Input {...p} type="number" min={0} max={112} step="0.5" value={f.weekly_hours} onChange={(e) => set({ weekly_hours: e.target.value })} />}</Field>
        </div>
        <div><h3 className="mb-2 text-sm font-semibold">{t("how_measure")}</h3><Chips label={t("how_measure")} value={f.kind} onChange={(kind) => set({ kind })} options={KINDS.map((k) => ({ value: k as string, label: t(`k_${k}`) }))} /><p className="mt-2 text-xs text-muted">{t(`k_${f.kind}_hint` as never)}</p></div>
        {(f.kind === "numeric" || f.kind === "maintenance") && (
          <div className="grid gap-4 sm:grid-cols-3">
            {f.kind === "numeric" ? <Field label={t("baseline")}>{(p) => <Input {...p} type="number" step="any" value={f.baseline} onChange={(e) => set({ baseline: e.target.value })} />}</Field>
              : <Field label={t("maintain")}>{(p) => <Select {...p} value={f.maintain} onChange={(e) => set({ maintain: e.target.value })}><option value="at_least">{t("at_least")}</option><option value="at_most">{t("at_most")}</option></Select>}</Field>}
            <Field label={t("target")}>{(p) => <Input {...p} type="number" step="any" required value={f.target} onChange={(e) => set({ target: e.target.value })} />}</Field>
            <Field label={t("unit")}>{(p) => <Input {...p} maxLength={30} placeholder={t("unit_hint")} value={f.unit} onChange={(e) => set({ unit: e.target.value })} />}</Field>
          </div>)}
        {long("minimum_action")}
        <details className="rounded-xl border border-line px-4 py-1" open={!!goal && !!(goal.obstacles || goal.resources || goal.parent_id)}>
          <summary className="flex min-h-11 items-center text-sm font-semibold">{t("plan_more")}</summary>
          <div className="space-y-5 pt-2 pb-4">
            {broader.length > 0 && <Field label={t("parent")}>{(p) => <Select {...p} value={f.parent_id} onChange={(e) => set({ parent_id: e.target.value })}><option value="">{c("none")}</option>{broader.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select>}</Field>}
            {others.length > 0 && <fieldset><legend className="mb-1.5 text-sm font-semibold">{t("depends_on")}</legend><div className="max-h-44 overflow-y-auto">{others.map((g) => <label key={g.id} className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" className="size-4.5 accent-(--primary)" checked={f.dependencies.includes(g.id)} onChange={(e) => set({ dependencies: e.target.checked ? [...f.dependencies, g.id] : f.dependencies.filter((x) => x !== g.id) })} />{g.title}</label>)}</div></fieldset>}
            {long("obstacles")}{long("recovery_plan")}{long("resources")}{long("measurement")}
            <div className="grid gap-5 sm:grid-cols-2"><Field label={t("start_date")}>{(p) => <Input {...p} type="date" value={f.start_date} onChange={(e) => set({ start_date: e.target.value })} />}</Field>
              <Field label={t("review_frequency")}>{(p) => <Select {...p} value={f.review_frequency} onChange={(e) => set({ review_frequency: e.target.value })}>{["daily", "weekly", "monthly", "quarterly"].map((k) => <option key={k} value={k}>{t(`r_${k}` as never)}</option>)}</Select>}</Field></div>
          </div>
        </details>
        <div className="flex gap-2"><Button type="submit" busy={save.isPending}>{c("save")}</Button><Button variant="ghost" onClick={onClose}>{c("cancel")}</Button></div>
      </form>
    </Dialog>
  );
}
