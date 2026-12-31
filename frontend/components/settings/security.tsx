"use client";

import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { useDates } from "@/lib/use-names";
import { Badge, Button, Card, CardTitle, Field, Input, Notice } from "../ui";

export function Security({ profile }: { profile: Profile }) {
  const t = useTranslations("security");
  const c = useTranslations("common");
  const dates = useDates();
  const { data } = useApi<{ id: string; user_agent: string; last_seen_at: string; current: boolean }[]>("/auth/sessions");
  const [p, setP] = useState({ current: "", next: "" });
  const change = useSend(() => ({ path: "/auth/password", body: { current: p.current, new: p.next } }), { done: t("changed"), onSuccess: () => setP({ current: "", next: "" }) });
  const end = useSend((id: string) => ({ path: `/auth/sessions/${id}`, method: "DELETE" }));
  if (profile.user.is_demo) return <Notice>{t("demo")}</Notice>;
  const device = (ua: string) => `${/Edg\//.exec(ua) ? "Edge" : /Firefox\//.exec(ua) ? "Firefox" : /Chrome\//.exec(ua) ? "Chrome" : /Safari\//.exec(ua) ? "Safari" : t("unknown")} · ${/iPhone|iPad/.exec(ua) ? "iOS" : /Android/.exec(ua) ? "Android" : /Windows/.exec(ua) ? "Windows" : /Mac/.exec(ua) ? "macOS" : /Linux/.exec(ua) ? "Linux" : "–"}`;
  return (
    <div className="space-y-5">
      <Card><CardTitle>{t("password")}</CardTitle><form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}><Field label={t("current")}>{(x) => <Input {...x} type="password" required autoComplete="current-password" value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} />}</Field><Field label={t("new")}>{(x) => <Input {...x} type="password" required autoComplete="new-password" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} />}</Field><div><Button type="submit" variant="soft" busy={change.isPending}>{t("change")}</Button></div></form></Card>
      <TwoFactor on={profile.user.totp_enabled} />
      <Card><CardTitle>{t("sessions")}</CardTitle><ul className="divide-y divide-line">{data?.map((s) => <li key={s.id} className="flex min-h-13 items-center gap-3 text-sm"><span className="flex-1"><span className="font-medium">{device(s.user_agent)}</span><span className="block text-xs text-muted">{dates.ago(s.last_seen_at)}</span></span>{s.current ? <Badge tone="good">{t("this_one")}</Badge> : <Button size="sm" variant="ghost" onClick={() => end.mutate(s.id)}>{t("end")}</Button>}</li>)}</ul></Card>
      <p className="text-xs text-muted">{c("email")}: {profile.user.email}</p>
    </div>
  );
}

function TwoFactor({ on }: { on: boolean }) {
  const t = useTranslations("security");
  const c = useTranslations("common");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const start = useSend<void, { secret: string; uri: string }>(() => ({ path: "/auth/2fa/start", body: { password } }), { keep: true, onSuccess: (r) => { setSecret(r); setPassword(""); } });
  const enable = useSend<void, { recovery_codes: string[] }>(() => ({ path: "/auth/2fa/enable", body: { code } }), { onSuccess: (r) => { setCodes(r.recovery_codes); setSecret(null); } });
  const disable = useSend(() => ({ path: "/auth/2fa/disable", body: { password } }), { done: t("off_done"), onSuccess: () => setPassword("") });
  return (
    <Card><CardTitle action={<Badge tone={on ? "good" : "plain"}>{t(on ? "on" : "off")}</Badge>}>{t("two_factor")}</CardTitle><p className="mb-4 text-sm text-muted">{t("two_factor_text")}</p>
      {codes && <Notice tone="gold" className="mb-4"><p className="font-semibold">{t("codes")}</p><p>{t("codes_text")}</p><ul className="mt-2 grid grid-cols-2 gap-1 font-mono">{codes.map((x) => <li key={x}>{x}</li>)}</ul></Notice>}
      {secret ? <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); enable.mutate(); }}><div className="flex flex-wrap items-center gap-5"><span className="rounded-xl bg-white p-3"><QRCodeSVG value={secret.uri} size={150} /></span><p className="max-w-60 text-sm">{t("scan")} <code className="break-all">{secret.secret}</code></p></div><Field label={t("code")} className="max-w-52">{(p) => <Input {...p} required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />}</Field><Button type="submit" busy={enable.isPending}>{t("turn_on")}</Button></form>
        : <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); (on ? disable : start).mutate(); }}><Field label={c("password")}>{(p) => <Input {...p} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field><Button type="submit" variant={on ? "outline" : "soft"} busy={start.isPending || disable.isPending}>{t(on ? "turn_off" : "set_up")}</Button></form>}
    </Card>
  );
}
