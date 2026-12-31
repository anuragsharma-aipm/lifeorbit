"use client";

import { useTranslations } from "use-intl";
import { useApi, useErrorText, useSend } from "@/lib/api";
import { useDates, useProfile } from "@/lib/use-names";
import type { Status } from "@/lib/types";
import { Badge, Button, Card, CardTitle, Failed, Loading } from "../ui";

interface Overview { edition: string; registration_open: boolean; jobs: Record<string, number>; users: { id: string; email: string; role: string; is_active: boolean; created_at: string; last_seen_at: string | null; two_factor: boolean }[] }

export function Admin() {
  const t = useTranslations("admin");
  const text = useErrorText();
  const dates = useDates();
  const { data: me } = useProfile();
  const { data: status } = useApi<Status>("/status");
  const { data, error } = useApi<Overview>("/admin/overview");
  const set = useSend<{ id: string; is_active: boolean }>((v) => ({ path: `/admin/users/${v.id}`, method: "PATCH", body: { is_active: v.is_active } }));
  if (error) return <Failed text={text(error)} />;
  if (!data) return <Loading />;
  return (
    <div className="space-y-5">
      <Card><CardTitle>{t("server")}</CardTitle><dl className="grid gap-x-8 text-sm sm:grid-cols-2">{([["edition", t(`e_${data.edition}` as never)], ["registration", t(data.registration_open ? "open" : "closed")], ["worker", t(status?.worker ? "working" : "not_working")], ["version", status?.version ?? "–"], ["jobs_done", data.jobs.done ?? 0], ["jobs_failed", data.jobs.failed ?? 0]] as const).map(([k, v]) => <div key={k} className="flex justify-between border-b border-line py-2"><dt className="text-muted">{t(k)}</dt><dd className="font-semibold">{v}</dd></div>)}</dl><p className="mt-3 text-sm text-muted">{t("env_note")}</p></Card>
      <Card><CardTitle>{t("people")}</CardTitle><ul className="divide-y divide-line">{data.users.map((u) => <li key={u.id} className="flex min-h-14 flex-wrap items-center gap-2 text-sm"><span className="min-w-0 flex-1"><span className="font-medium break-all">{u.email}</span> {u.role === "admin" && <Badge tone="primary">{t("admin")}</Badge>} {u.two_factor && <Badge>{t("two_factor")}</Badge>}<span className="block text-xs text-muted">{u.last_seen_at ? t("seen", { when: dates.ago(u.last_seen_at) }) : t("never")}</span></span>{u.id !== me?.user.id && <Button size="sm" variant="ghost" onClick={() => set.mutate({ id: u.id, is_active: !u.is_active })}>{t(u.is_active ? "block" : "unblock")}</Button>}</li>)}</ul></Card>
      <p className="text-sm text-muted">{t("cannot_read")}</p>
    </div>
  );
}
