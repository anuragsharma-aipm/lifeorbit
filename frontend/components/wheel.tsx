"use client";

import { Activity, BookOpen, Briefcase, Compass, HandHeart, Home, House, Leaf, Music, Palette, Sparkles, Target, Users, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import type { Dimension } from "@/lib/types";
import { useDimensionName } from "@/lib/use-names";

export const AREA_ICONS: Record<string, typeof Activity> = {
  physical: Activity, mental: Leaf, career: Briefcase, financial: Wallet, family: Home, friendships: Users, learning: BookOpen,
  spirituality: Sparkles, recreation: Music, community: HandHeart, discipline: Target, environment: House, custom: Palette, compass: Compass,
};
export const areaIcon = (d: Pick<Dimension, "key">) => AREA_ICONS[d.key ?? "custom"] ?? Palette;

/** Colour shows the distance between now and wanted. It never says that an area is good or bad. */
export function gapState(d: Pick<Dimension, "rating" | "desired">): "unrated" | "there" | "near" | "far" {
  if (d.rating === null) return "unrated";
  const gap = (d.desired ?? d.rating) - d.rating;
  return gap <= 0 ? "there" : gap <= 2 ? "near" : "far";
}
export const GAP_COLOUR = { there: "var(--wheel-good)", near: "var(--wheel-mid)", far: "var(--wheel-gold)", unrated: "var(--line)" };

function useEased(target: number[]) {
  const [shown, setShown] = useState(() => target.map(() => 0));
  const from = useRef(shown);
  const key = target.join();
  useEffect(() => {
    const goal = key.split(",").map(Number);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";
    const start = from.current;
    const t0 = performance.now();
    let id = 0;
    const step = (now: number) => {
      const p = still ? 1 : Math.min(1, (now - t0) / 600);
      const k = 1 - (1 - p) ** 3;
      const next = goal.map((g, i) => (start[i] ?? 0) + (g - (start[i] ?? 0)) * k);
      from.current = next;
      setShown(next);
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [key]);
  return shown;
}

const C = 220;
const INNER = 58;
const OUTER = 168;
const point = (r: number, a: number) => [C + r * Math.sin(a), C - r * Math.cos(a)] as const;
const radius = (v: number) => INNER + (v / 10) * (OUTER - INNER);
const f2 = (n: number) => n.toFixed(2);
function sector(r0: number, r1: number, a: number, b: number) {
  const large = b - a > Math.PI ? 1 : 0;
  const [x1, y1] = point(r1, a), [x2, y2] = point(r1, b), [x3, y3] = point(r0, b), [x4, y4] = point(r0, a);
  return `M${f2(x1)} ${f2(y1)}A${f2(r1)} ${f2(r1)} 0 ${large} 1 ${f2(x2)} ${f2(y2)}L${f2(x3)} ${f2(y3)}A${r0} ${r0} 0 ${large} 0 ${f2(x4)} ${f2(y4)}Z`;
}
function arc(r: number, a: number, b: number) {
  const [x1, y1] = point(r, a), [x2, y2] = point(r, b);
  return `M${f2(x1)} ${f2(y1)}A${f2(r)} ${f2(r)} 0 ${b - a > Math.PI ? 1 : 0} 1 ${f2(x2)} ${f2(y2)}`;
}

export function Wheel({ dimensions, index, compare, onSelect, className }: {
  dimensions: Dimension[]; index: number | null; compare?: Record<string, number>; onSelect: (id: string) => void; className?: string;
}) {
  const t = useTranslations("orbit");
  const name = useDimensionName();
  const [focus, setFocus] = useState<string | null>(null);
  const eased = useEased(dimensions.map((d) => d.rating ?? 0));
  // Importance sets the width, so the picture shows the person's own idea of balance. Small ones stay large enough to tap.
  const widths = dimensions.map((d) => Math.max(d.weight, 2.5));
  const total = widths.reduce((a, b) => a + b, 0);
  const edges = widths.reduce<number[]>((acc, w) => [...acc, acc[acc.length - 1] + (w / total) * 2 * Math.PI], [0]);
  const current = dimensions.find((d) => d.id === focus);

  return (
    <svg viewBox="0 0 440 440" className={className} role="group" aria-label={t("wheel_label")}>
      <circle cx={C} cy={C} r={199} fill="none" stroke="var(--line)" />
      {[5, 10].map((v) => <circle key={v} cx={C} cy={C} r={radius(v)} fill="none" stroke="var(--line)" strokeDasharray="1 5" />)}
      {dimensions.map((d, i) => {
        const pad = 0.013;
        const a = edges[i] + pad, b = edges[i + 1] - pad, mid = (a + b) / 2;
        const state = gapState(d);
        const [px, py] = point(199, mid);
        const Icon = areaIcon(d);
        const before = compare?.[d.id];
        const on = focus === d.id;
        return (
          <a key={d.id} href={`/orbit/${d.id}`} className="outline-none" aria-label={t("segment", { name: name(d), rating: d.rating ?? "–", desired: d.desired ?? "–" })}
            onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); onSelect(d.id); }}
            onFocus={() => setFocus(d.id)} onBlur={() => setFocus(null)} onMouseEnter={() => setFocus(d.id)} onMouseLeave={() => setFocus(null)}>
            <path d={sector(INNER, 212, a, b)} fill="transparent" />
            <path d={sector(INNER, OUTER, a, b)} fill="var(--sunken)" />
            {d.rating !== null && <path d={sector(INNER, Math.max(INNER + 1, radius(eased[i] ?? 0)), a, b)} fill={GAP_COLOUR[state]} opacity={focus && !on ? 0.45 : 0.92} className="transition-opacity" />}
            {before !== undefined && <path d={arc(radius(before), a, b)} fill="none" stroke="var(--ink)" strokeWidth={2} strokeDasharray="3 3" />}
            {d.desired !== null && <path d={arc(radius(d.desired), a, b)} fill="none" stroke="var(--violet)" strokeWidth={3} strokeLinecap="round" />}
            <circle cx={px} cy={py} r={14} fill={on ? "var(--primary)" : "var(--surface)"} stroke={on ? "var(--primary)" : "var(--line)"} strokeWidth={1.5} />
            <Icon x={px - 7.5} y={py - 7.5} width={15} height={15} color={on ? "var(--primary-ink)" : "var(--ink)"} aria-hidden />
          </a>
        );
      })}
      <circle cx={C} cy={C} r={INNER - 5} fill="var(--surface)" />
      <g pointerEvents="none" aria-hidden textAnchor="middle" fill="var(--ink)">
        {current ? (
          <foreignObject x={C - 47} y={C - 44} width={94} height={88}>
            <div className="flex h-full flex-col items-center justify-center text-center leading-tight">
              <span className="text-xl font-semibold">{current.rating ?? "–"}<span className="text-xs font-normal text-muted"> / {current.desired ?? "–"}</span></span>
              <span className="mt-1 line-clamp-3 text-[0.62rem] font-semibold">{name(current)}</span>
            </div>
          </foreignObject>
        ) : (
          <>
            <text x={C} y={C + 6} fontSize={33} className="font-display">{index === null ? "–" : Math.round(index)}</text>
            <text x={C} y={C + 24} fontSize={10.5} fill="var(--muted)">{t("of_100")}</text>
          </>
        )}
      </g>
    </svg>
  );
}

export function WheelKey({ compared }: { compared?: string }) {
  const t = useTranslations("orbit");
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
      {(["there", "near", "far"] as const).map((k) => <li key={k} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: GAP_COLOUR[k] }} />{t(`gap_${k}`)}</li>)}
      <li className="flex items-center gap-1.5"><span className="h-[3px] w-4 rounded bg-violet" />{t("desired")}</li>
      {compared && <li className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-ink" />{compared}</li>}
    </ul>
  );
}
