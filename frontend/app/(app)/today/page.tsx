"use client";

import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, LayoutGrid, Maximize2, Minimize2, Pencil, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { SuggestionCard } from "@/components/shared";
import { TemplatePicker } from "@/components/template-picker";
import { Button, cn, Confirm, Dialog, Failed, Field, IconButton, Input, Loading, Menu, MenuItem, Notice } from "@/components/ui";
import { WIDGETS } from "@/components/widgets";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { Dashboard, Dashboards, Today, WidgetSpec } from "@/lib/types";

const SPAN = ["", "lg:col-span-1", "sm:col-span-2 lg:col-span-2", "sm:col-span-2 lg:col-span-3", "sm:col-span-2 lg:col-span-4"];

export default function TodayPage() {
  const t = useTranslations("dashboard");
  const text = useErrorText();
  const { data: d, error, refetch } = useApi<Today>("/today", { refetchInterval: 300_000 });
  const { data: boards } = useApi<Dashboards>("/dashboards");
  const [editing, setEditing] = useState<Dashboard | null>(null);
  const [picking, setPicking] = useState(false);
  const activate = useSend((id: string) => ({ path: `/dashboards/${id}/activate` }));
  const make = useSend<string, Dashboard>((key) => ({ path: `/dashboards/from-template/${key}` }), { onSuccess: (r) => { setPicking(false); if (r.template === "custom") setEditing(r); } });
  if (error && !d) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!d || !boards) return <Loading className="min-h-96" />;
  const active = boards.dashboards.find((x) => x.active) ?? boards.dashboards[0];
  const called = (x: Dashboard) => x.name || t(`t_${x.template}` as never);
  const visible = active.widgets.filter((w) => !w.hidden);

  if (editing) return <Editor key={editing.id} board={editing} all={boards.widgets} canDelete={boards.dashboards.length > 1} onDone={() => setEditing(null)} />;
  return (
    <>
      <div className="mb-1 flex justify-end gap-1">
        <Menu trigger={<Button variant="ghost" size="sm"><LayoutGrid size={15} aria-hidden />{called(active)}<ChevronDown size={14} aria-hidden /></Button>}>
          {boards.dashboards.filter((x) => x.id !== active.id).map((x) => <MenuItem key={x.id} onSelect={() => activate.mutate(x.id)}>{called(x)}</MenuItem>)}
          <MenuItem onSelect={() => setPicking(true)}>{t("new_from_template")}</MenuItem>
        </Menu>
        <Button variant="ghost" size="sm" onClick={() => setEditing(active)}><Pencil size={15} aria-hidden />{t("customise")}</Button>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {visible.map((w, i) => {
          const W = WIDGETS[w.type];
          return <div key={w.type} className={cn("min-w-0", w.type === "greeting" ? "sm:col-span-2 lg:col-span-4" : SPAN[w.size])}>{W && <W d={d} />}{i === 0 && d.suggestions[0] && <div className="mt-4"><SuggestionCard key={d.suggestions[0].signature} s={d.suggestions[0]} compact /></div>}</div>;
        })}
      </div>
      {visible.length <= 1 && <Notice className="mt-6 flex flex-wrap items-center justify-between gap-3"><span>{t("empty")}</span><Button size="sm" onClick={() => setEditing(active)}>{t("add_widgets")}</Button></Notice>}
      <Dialog open={picking} onClose={() => setPicking(false)} title={t("new_from_template")} description={t("new_hint")} wide><TemplatePicker templates={boards.templates} value={null} onChange={(k) => !make.isPending && make.mutate(k)} /></Dialog>
    </>
  );
}

function Editor({ board, all, canDelete, onDone }: { board: Dashboard; all: Record<string, number>; canDelete: boolean; onDone: () => void }) {
  const t = useTranslations("dashboard");
  const c = useTranslations("common");
  const [name, setName] = useState(board.name);
  const [rows, setRows] = useState<WidgetSpec[]>(board.widgets);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const save = useSend(() => ({ path: `/dashboards/${board.id}`, method: "PUT", body: { name: name.trim(), widgets: rows } }), { done: t("saved"), onSuccess: onDone });
  const remove = useSend(() => ({ path: `/dashboards/${board.id}`, method: "DELETE" }), { onSuccess: onDone });
  const change = (type: string, x: Partial<WidgetSpec>) => setRows((r) => r.map((w) => (w.type === type ? { ...w, ...x } : w)));
  const shown = rows.filter((w) => !w.hidden);
  const off = Object.keys(all).filter((k) => !shown.some((w) => w.type === k));
  const move = (type: string, by: number) => setRows((r) => {
    const vis = r.filter((w) => !w.hidden), i = vis.findIndex((w) => w.type === type), j = i + by;
    return j < 0 || j >= vis.length ? r : [...arrayMove(vis, i, j), ...r.filter((w) => w.hidden)];
  });
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setRows((r) => { const vis = r.filter((w) => !w.hidden); return [...arrayMove(vis, vis.findIndex((w) => w.type === active.id), vis.findIndex((w) => w.type === over.id)), ...r.filter((w) => w.hidden)]; });
  };
  const show = (type: string) => setRows((r) => [...r.filter((w) => w.type !== type && !w.hidden), { type, size: all[type], hidden: false }, ...r.filter((w) => w.type !== type && w.hidden)]);

  return (
    <>
      <div className="sticky top-14 z-20 -mx-4 mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line bg-bg px-4 py-3 md:-mx-8 md:px-8">
        <Field label={t("name")} className="w-64 max-w-full">{(p) => <Input {...p} maxLength={80} placeholder={t(`t_${board.template}` as never)} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <div className="flex flex-wrap gap-2">
          {canDelete && <Confirm trigger={<Button variant="ghost"><Trash2 size={16} aria-hidden />{c("delete")}</Button>} title={c("delete_sure")} text={t("delete_text")} action={c("delete")} onConfirm={() => remove.mutate()} />}
          <Button variant="outline" onClick={onDone}>{c("cancel")}</Button><Button busy={save.isPending} onClick={() => save.mutate()}>{t("save_layout")}</Button>
        </div>
      </div>
      <p className="mb-4 text-sm text-muted">{t("edit_hint")}</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={shown.map((w) => w.type)} strategy={rectSortingStrategy}>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {shown.map((w, i) => <Tile key={w.type} w={w} first={i === 0} last={i === shown.length - 1} onMove={(by) => move(w.type, by)} onSize={(by) => change(w.type, { size: Math.min(4, Math.max(1, w.size + by)) })} onHide={() => change(w.type, { hidden: true })} />)}
          </ul>
        </SortableContext>
      </DndContext>
      {off.length > 0 && <section className="mt-8"><h2 className="mb-3 font-semibold">{t("add_widgets")}</h2><div className="flex flex-wrap gap-2">{off.map((k) => <Button key={k} size="sm" variant="outline" onClick={() => show(k)}>+ {t(`w_${k}` as never)}</Button>)}</div></section>}
    </>
  );
}

function Tile({ w, first, last, onMove, onSize, onHide }: { w: WidgetSpec; first: boolean; last: boolean; onMove: (by: number) => void; onSize: (by: number) => void; onHide: () => void }) {
  const t = useTranslations("dashboard");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: w.type });
  const label = t(`w_${w.type}` as never);
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("rounded-2xl border border-line bg-surface p-3", SPAN[w.size], isDragging && "z-10 border-primary opacity-80")}>
      <div className="flex items-center gap-1">
        <button ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={t("drag", { name: label })} className="grid size-11 shrink-0 cursor-grab touch-none place-items-center text-muted"><GripVertical size={18} aria-hidden /></button>
        <span className="min-w-0 flex-1 text-sm font-semibold">{label}</span>
        <IconButton label={t("hide", { name: label })} onClick={onHide}><X size={16} /></IconButton>
      </div>
      <div className="mt-1 flex items-center justify-between">
        <span className="flex"><IconButton label={t("earlier", { name: label })} disabled={first} onClick={() => onMove(-1)}><ArrowUp size={16} /></IconButton><IconButton label={t("later", { name: label })} disabled={last} onClick={() => onMove(1)}><ArrowDown size={16} /></IconButton></span>
        {w.type !== "greeting" && <span className="flex items-center"><IconButton label={t("narrower", { name: label })} disabled={w.size === 1} onClick={() => onSize(-1)}><Minimize2 size={15} /></IconButton><span className="text-xs text-muted" aria-live="polite">{t("width", { n: w.size })}</span><IconButton label={t("wider", { name: label })} disabled={w.size === 4} onClick={() => onSize(1)}><Maximize2 size={15} /></IconButton></span>}
      </div>
    </li>
  );
}
