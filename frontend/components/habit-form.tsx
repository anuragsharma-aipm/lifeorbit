"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import type { Goal, Habit } from "@/lib/types";
import { useDates } from "@/lib/use-names";
import { DimensionSelect } from "./shared";
import { Button, Chips, Dialog, Field, Input, Select } from "./ui";

export function DayChips({ value, onChange, label }: { value: number[]; onChange: (v: number[]) => void; label: string }) {
  const dates = useDates();
  return <Chips multiple label={label} value={value} onChange={(d) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())} options={[0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: d, label: dates.weekdayName(d), name: dates.weekdayName(d, "long") }))} />;
}

export function HabitForm({ habit, dimension, onClose }: { habit?: Habit; dimension?: string; onClose: () => void }) {
  const t = useTranslations("habits");
  const c = useTranslations("common");
  const { data: goals } = useApi<Goal[]>("/goals");
  const [f, setF] = useState({
    title: habit?.title ?? "", cue: habit?.cue ?? "", minimum: habit?.minimum ?? "", schedule: habit?.schedule ?? "days", days: habit?.days ?? [0, 1, 2, 3, 4, 5, 6], times_per_week: habit?.times_per_week ?? 3,
    dimension_id: habit?.dimension_id ?? dimension ?? null, goal_id: habit?.goal_id ?? "",
  });
  const set = (x: Partial<typeof f>) => setF((old) => ({ ...old, ...x }));
  const save = useSend(() => ({ path: habit ? `/habits/${habit.id}` : "/habits", method: habit ? "PATCH" : "POST", body: { ...f, title: f.title.trim(), goal_id: f.goal_id || null } }), { done: t("saved"), onSuccess: onClose });
  return (
    <Dialog open onClose={onClose} title={t(habit ? "edit_title" : "new_title")} description={t("form_hint")}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label={t("f_title")}>{(p) => <Input {...p} required maxLength={160} value={f.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
        <Field label={t("cue")} hint={t("cue_hint")}>{(p) => <Input {...p} maxLength={200} value={f.cue} onChange={(e) => set({ cue: e.target.value })} />}</Field>
        <Field label={t("minimum")} hint={t("minimum_hint")}>{(p) => <Input {...p} maxLength={200} value={f.minimum} onChange={(e) => set({ minimum: e.target.value })} />}</Field>
        <div className="space-y-3"><Chips label={t("when")} value={f.schedule} onChange={(schedule) => set({ schedule })} options={[{ value: "days", label: t("on_days") }, { value: "weekly", label: t("times_week") }]} />
          {f.schedule === "days" ? <DayChips label={t("on_days")} value={f.days} onChange={(days) => set({ days })} /> : <Field label={t("how_many")}>{(p) => <Input {...p} type="number" min={1} max={7} value={f.times_per_week} onChange={(e) => set({ times_per_week: Number(e.target.value) })} />}</Field>}</div>
        <Field label={t("area")}>{(p) => <DimensionSelect id={p.id} value={f.dimension_id} onChange={(dimension_id) => set({ dimension_id })} />}</Field>
        {!!goals?.length && <Field label={t("goal")}>{(p) => <Select {...p} value={f.goal_id} onChange={(e) => set({ goal_id: e.target.value })}><option value="">{c("none")}</option>{goals.filter((g) => g.status === "active").map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select>}</Field>}
        <div className="flex gap-2"><Button type="submit" busy={save.isPending} disabled={f.schedule === "days" && !f.days.length}>{c("save")}</Button><Button variant="ghost" onClick={onClose}>{c("cancel")}</Button></div>
      </form>
    </Dialog>
  );
}
