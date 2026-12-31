"use client";

import { useRef, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { useDates } from "@/lib/use-names";
import { Button, Card, CardTitle, Confirm, Dialog, Field, Input, Loading, Notice, Switch } from "../ui";
import { usePatchProfile } from "./general";

const CSV = [["checkins", true], ["activities", true], ["transactions", true], ["learning", true], ["tasks", false]] as const;

export function DataManagement() {
  const t = useTranslations("data");
  const c = useTranslations("common");
  const file = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<File | null>(null);
  const restore = useSend<File, { restored: Record<string, number> }>((f) => { const form = new FormData(); form.append("file", f); return { path: "/data/restore", form }; }, { done: t("restored"), onSuccess: () => setChosen(null) });
  return (
    <div className="space-y-5">
      <Card><CardTitle>{t("export")}</CardTitle><p className="mb-4 text-sm text-muted">{t("export_text")}</p><Button onClick={() => { location.href = "/api/v1/data/export"; }}>{t("export_button")}</Button></Card>
      <Card><CardTitle>{t("restore")}</CardTitle><p className="mb-4 text-sm text-muted">{t("restore_text")}</p><Button variant="outline" onClick={() => file.current?.click()}>{t("choose")}</Button><input ref={file} type="file" hidden accept="application/json,.json" aria-label={t("choose")} onChange={(e) => { setChosen(e.target.files?.[0] ?? null); e.target.value = ""; }} /></Card>
      <Dialog open={!!chosen} onClose={() => setChosen(null)} title={t("replace_title")} description={t("replace_text", { file: chosen?.name ?? "" })}><div className="flex gap-2"><Button variant="danger" busy={restore.isPending} onClick={() => chosen && restore.mutate(chosen)}>{t("replace")}</Button><Button variant="ghost" onClick={() => setChosen(null)}>{c("cancel")}</Button></div></Dialog>
      <Card><CardTitle>{t("csv")}</CardTitle><p className="mb-3 text-sm text-muted">{t("csv_text")}</p><ul className="divide-y divide-line">{CSV.map(([k, both]) => <CsvRow key={k} name={k} both={both} />)}</ul></Card>
    </div>
  );
}
function CsvRow({ name, both }: { name: string; both: boolean }) {
  const t = useTranslations("data");
  const file = useRef<HTMLInputElement>(null);
  const [added, setAdded] = useState<number | null>(null);
  const send = useSend<File, { added: number }>((f) => { const form = new FormData(); form.append("file", f); return { path: `/data/csv/${name}`, form }; }, { onSuccess: (r) => setAdded(r.added) });
  const label = t(`c_${name}` as never);
  return <li className="flex min-h-13 flex-wrap items-center gap-2 text-sm"><span className="flex-1 font-medium">{label}{added !== null && <span role="status" className="ms-2 font-normal text-good">{t("added", { n: added })}</span>}</span><Button size="sm" variant="ghost" aria-label={`${t("download")}: ${label}`} onClick={() => { location.href = `/api/v1/data/csv/${name}`; }}>{t("download")}</Button>{both && <><Button size="sm" variant="ghost" busy={send.isPending} aria-label={`${t("import")}: ${label}`} onClick={() => file.current?.click()}>{t("import")}</Button><input ref={file} type="file" hidden accept=".csv,text/csv" aria-label={`${t("import")}: ${label}`} onChange={(e) => { const f = e.target.files?.[0]; if (f) send.mutate(f); e.target.value = ""; }} /></>}</li>;
}

export function Backups({ profile }: { profile: Profile }) {
  const t = useTranslations("data");
  const c = useTranslations("common");
  const f = useFormatter();
  const dates = useDates();
  const patch = usePatchProfile();
  const { data } = useApi<{ name: string; size: number; at: string }[]>("/data/backups");
  const [keep, setKeep] = useState(String(profile.backup?.keep ?? 14));
  const make = useSend(() => ({ path: "/data/backups" }), { done: t("backed_up") });
  const restore = useSend((n: string) => ({ path: `/data/backups/${n}/restore` }), { done: t("restored") });
  const del = useSend((n: string) => ({ path: `/data/backups/${n}`, method: "DELETE" }));
  if (!data) return <Loading />;
  return (
    <div className="space-y-5">
      <Card><Switch label={t("daily")} hint={t("daily_hint")} checked={!!profile.backup?.enabled} onChange={(enabled) => patch.mutate({ backup: { enabled } })} /><form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); patch.mutate({ backup: { keep: Math.max(1, Number(keep)) } }); }}><Field label={t("keep")}>{(p) => <Input {...p} className="w-28" type="number" min={1} max={365} value={keep} onChange={(e) => setKeep(e.target.value)} />}</Field><Button type="submit" variant="soft">{c("save")}</Button></form></Card>
      <Card><CardTitle action={<Button size="sm" busy={make.isPending} onClick={() => make.mutate()}>{t("now")}</Button>}>{t("backups")}</CardTitle>{!data.length && <p className="text-sm text-muted">{t("no_backups")}</p>}<ul className="divide-y divide-line">{data.map((b) => <li key={b.name} className="flex min-h-13 flex-wrap items-center gap-2 text-sm"><span className="flex-1"><span className="font-medium">{dates.moment(b.at)}</span> <span className="text-muted">{t("kb", { n: f.number(Math.max(1, Math.round(b.size / 1024))) })}</span></span><Confirm trigger={<Button size="sm" variant="ghost">{t("restore_short")}</Button>} title={t("replace_title")} text={t("replace_text", { file: dates.moment(b.at) })} action={t("replace")} onConfirm={() => restore.mutate(b.name)} /><Button size="sm" variant="ghost" onClick={() => del.mutate(b.name)}>{c("delete")}</Button></li>)}</ul></Card>
      <Notice tone="gold">{t("key_warning")}</Notice>
    </div>
  );
}
