"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { useSend } from "@/lib/api";
import { Button, IconButton, Input } from "./ui";

export function Memory({ m }: { m: { id: string; content: string } }) {
  const t = useTranslations("team");
  const c = useTranslations("common");
  const [v, setV] = useState(m.content);
  const save = useSend(() => ({ path: `/agents/memories/${m.id}`, method: "PATCH", body: { content: v } }), { done: c("saved") });
  const del = useSend(() => ({ path: `/agents/memories/${m.id}`, method: "DELETE" }));
  return <li className="flex gap-1.5"><Input aria-label={t("memory")} maxLength={300} value={v} onChange={(e) => setV(e.target.value)} />{v !== m.content && v.trim() && <Button size="sm" className="min-h-11" onClick={() => save.mutate()}>{c("save")}</Button>}<IconButton label={c("delete")} onClick={() => del.mutate()}><Trash2 size={15} /></IconButton></li>;
}
