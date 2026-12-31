"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useState } from "react";
import { useTranslations } from "use-intl";
import { SupportCard } from "@/components/support";
import { Badge, Button, Chips, Confirm, Dialog, Failed, Field, Input, Loading, PageHeader, Textarea } from "@/components/ui";
import { api, useApi, useErrorText, useSend } from "@/lib/api";
import { useDates, useProfile } from "@/lib/use-names";

interface Entry { id: string; date: string; kind: "journal" | "gratitude" | "decision"; title: string | null; body: string; prompt: string | null }
const KINDS = ["journal", "gratitude", "decision"] as const;

export default function Page() {
  return <Suspense fallback={<Loading />}><Journal /></Suspense>;
}

function Journal() {
  const t = useTranslations("journal");
  const daily = useTranslations("daily");
  const text = useErrorText();
  const dates = useDates();
  const asked = useSearchParams().get("prompt");
  const first = asked && /^[0-6]$/.test(asked) ? daily(`reflect_${asked}` as never) : "";
  const [editing, setEditing] = useState<Partial<Entry> | null>(first ? { kind: "journal", prompt: first } : null);
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [support, setSupport] = useState(false);
  const query = useDeferredValue(q);
  const { data, error, refetch } = useApi<Entry[]>(`/journal/search?kind=${kind}&q=${encodeURIComponent(query)}`);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("title")} intro={t("intro")}><Button onClick={() => setEditing({ kind: "journal" })}>{t("write")}</Button></PageHeader>
      {support && <div className="mb-6"><SupportCard /></div>}
      <div className="mb-6 flex flex-wrap items-center gap-3"><Chips label={t("kind")} value={kind} onChange={setKind} options={[{ value: "", label: t("all") }, ...KINDS.map((k) => ({ value: k as string, label: t(`k_${k}`) }))]} /><Input type="search" className="max-w-60" aria-label={t("search")} placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {error ? <Failed text={text(error)} retry={() => refetch()} /> : !data ? <Loading /> : data.length === 0 ? <p className="text-muted">{q || kind ? t("none_found") : t("empty")}</p> : (
        <ul className="divide-y divide-line">{data.map((e) => (
          <li key={e.id}><button className="group block w-full py-5 text-start" onClick={() => setEditing(e)}><span className="flex items-center gap-2 text-xs text-muted">{dates.full(e.date)}{e.kind !== "journal" && <Badge>{t(`k_${e.kind}`)}</Badge>}</span>{(e.title || e.prompt) && <span className="mt-1 block font-display text-xl group-hover:text-primary">{e.title || e.prompt}</span>}<span className="mt-1 line-clamp-3 text-sm whitespace-pre-wrap text-muted">{e.body}</span></button></li>))}</ul>)}
      <p className="mt-8 text-xs text-muted">{t("private")}</p>
      {editing && <Editor entry={editing} onClose={() => setEditing(null)} onSupport={() => setSupport(true)} />}
    </div>
  );
}

function Editor({ entry, onClose, onSupport }: { entry: Partial<Entry>; onClose: () => void; onSupport: () => void }) {
  const t = useTranslations("journal");
  const c = useTranslations("common");
  const { data: profile } = useProfile();
  const [f, setF] = useState({ kind: entry.kind ?? "journal", title: entry.title ?? "", body: entry.body ?? "", date: entry.date ?? "" });
  const save = useSend(() => ({ path: entry.id ? `/journal/${entry.id}` : "/journal", method: entry.id ? "PATCH" : "POST", body: { ...f, date: f.date || profile!.today, title: f.title.trim() || null, prompt: entry.prompt ?? null } }), {
    done: c("saved"), onSuccess: async () => { const r = await api<{ support: boolean }>("/journal/check", { method: "POST", body: { text: f.body } }).catch(() => null); if (r?.support) onSupport(); onClose(); },
  });
  const remove = useSend(() => ({ path: `/journal/${entry.id}`, method: "DELETE" }), { onSuccess: onClose });
  return (
    <Dialog open onClose={onClose} title={entry.prompt || t(entry.id ? "edit" : "new")} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Chips label={t("kind")} value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={KINDS.map((k) => ({ value: k, label: t(`k_${k}`) }))} />
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]"><Field label={t("title_optional")}>{(p) => <Input {...p} maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field><Field label={c("date")}>{(p) => <Input {...p} type="date" max={profile?.today} value={f.date || profile?.today || ""} onChange={(e) => setF({ ...f, date: e.target.value })} />}</Field></div>
        <Field label={t(`body_${f.kind}`)}>{(p) => <Textarea {...p} required rows={9} maxLength={50000} className="text-base md:text-base" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />}</Field>
        <div className="flex flex-wrap gap-2"><Button type="submit" busy={save.isPending} disabled={!f.body.trim()}>{c("save")}</Button><Button variant="ghost" onClick={onClose}>{c("cancel")}</Button>{entry.id && <Confirm trigger={<Button variant="ghost" className="ms-auto">{c("delete")}</Button>} title={c("delete_sure")} text={t("delete_text")} action={c("delete")} onConfirm={() => remove.mutate()} />}</div>
      </form>
    </Dialog>
  );
}
