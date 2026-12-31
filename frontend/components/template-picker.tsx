"use client";

import { useTranslations } from "use-intl";
import { cn } from "./ui";

export function TemplatePicker({ templates, value, onChange }: { templates: Record<string, { type: string }[]>; value: string | null; onChange: (k: string) => void }) {
  const t = useTranslations("dashboard");
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t("templates")}>
      {Object.entries(templates).map(([k, w]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={cn("rounded-2xl border p-4 text-start", value === k ? "border-primary bg-primary-soft" : "border-line bg-surface hover:border-primary/50")}>
          <span className="font-semibold">{t(`t_${k}` as never)}</span>
          <span className="mt-1 block text-xs text-muted">{k === "custom" ? t("t_custom_text") : w.filter((x) => x.type !== "greeting").map((x) => t(`w_${x.type}` as never)).join(" · ")}</span>
        </button>
      ))}
    </div>
  );
}
