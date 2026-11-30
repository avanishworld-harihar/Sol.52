"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, LayoutTemplate, Loader2, X } from "lucide-react";
import { RESIDENTIAL_TEMPLATE_OPTIONS, writeDefaultResidentialPreset } from "@/lib/proposal-default-preset-storage";
import type { ProposalPresetId } from "@/lib/proposal-preset-engine";

const RateCard = dynamic(() => import("@/components/installer/installer-rate-card-workspace").then(m => m.InstallerRateCardWorkspace), {
  loading: () => <p className="flex items-center gap-2 p-8"><Loader2 className="h-4 w-4 animate-spin" />Loading rate card…</p>,
});

export function BuilderTools({ presetId, onSelectPreset }: {
  presetId: ProposalPresetId | null;
  onSelectPreset: (id: ProposalPresetId) => void;
}) {
  const [panel, setPanel] = useState<"rates" | "design" | null>(null);
  const [selected, setSelected] = useState(presetId);
  const [makeDefault, setMakeDefault] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!panel) return;
    const el = dialog.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el?.showModal();
    return () => { el?.close(); document.body.style.overflow = previousOverflow; };
  }, [panel]);
  const commercial = presetId?.startsWith("commercial_");
  const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-teal-400 hover:bg-teal-50 focus-visible:outline-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";
  return <>
    <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white/90 p-2 dark:border-slate-800 dark:bg-slate-900">
      <button className={button} type="button" onClick={() => setPanel("rates")}><BookOpen className="h-4 w-4" />Rate Card</button>
      <button className={button} type="button" onClick={() => { setSelected(presetId); setMakeDefault(false); setPanel("design"); }}><LayoutTemplate className="h-4 w-4" />Design / Preset</button>
      <p className="px-2 text-xs text-slate-500">यहीं से rates और proposal design बदलें</p>
    </div>
    {panel && <dialog aria-labelledby="builder-tool-title" ref={dialog} onCancel={() => setPanel(null)} onClose={() => setPanel(null)} className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-3xl border-0 bg-slate-50 p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/40 dark:bg-slate-950 dark:text-white">
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div><p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Proposal workspace</p><h2 className="mt-1 text-xl font-bold" id="builder-tool-title">{panel === "rates" ? "Rate Card" : "अपना proposal design चुनें"}</h2><p className="mt-2 text-sm text-slate-500">{panel === "rates" ? "मुख्य Rate Card में बदलाव current draft और नए proposals की कीमत पर लागू होंगे।" : "इस proposal का design बदलें। ग्राहक और system की जानकारी सुरक्षित रहेगी।"}</p></div>
          <button type="button" autoFocus onClick={() => setPanel(null)} aria-label="Close and return to builder" className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><X className="h-5 w-5" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {panel === "rates" ? <RateCard embedded /> : commercial ? <div className="rounded-2xl border border-teal-200 bg-teal-50 p-5 text-sm text-teal-950">Commercial और HT का चुनाव connection और calculations बदलता है। Builder के Connection section से सही connection चुनें।</div> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{RESIDENTIAL_TEMPLATE_OPTIONS.map((option, index) => <button type="button" key={option.id} onClick={() => setSelected(option.id)} aria-pressed={selected === option.id} className={`overflow-hidden rounded-2xl border-2 text-left transition ${selected === option.id ? "border-teal-600 ring-2 ring-teal-100" : "border-slate-200 hover:border-teal-300 dark:border-slate-700"}`}>
            <div aria-hidden className={`relative h-28 p-4 ${index % 3 === 0 ? "bg-slate-900" : index % 3 === 1 ? "bg-teal-950" : "bg-amber-100"}`}><div className="h-1 w-8 rounded bg-teal-400" /><div className="mt-5 h-2 w-3/4 rounded bg-slate-400/50" /><div className="mt-2 h-1 w-1/2 rounded bg-slate-400/40" /><div className="mt-4 grid grid-cols-3 gap-1">{[0,1,2].map(n => <div key={n} className="h-5 rounded bg-slate-400/20" />)}</div></div>
            <div className="bg-white p-3 dark:bg-slate-900"><span className="flex items-center justify-between text-sm font-bold">{option.label}{selected === option.id && <Check className="h-4 w-4 text-teal-600" />}</span><span className="mt-1 block text-[11px] text-slate-500">Style illustration · {option.label}</span></div>
          </button>)}</div>}
        </div>
        <footer className="shrink-0 space-y-3 border-t border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          {panel === "design" && !commercial && <><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={makeDefault} onChange={e => setMakeDefault(e.target.checked)} />अगले proposals का default भी बनाएँ</label><button type="button" disabled={!selected} className="min-h-11 w-full rounded-xl bg-teal-700 px-4 font-semibold text-white disabled:opacity-50" onClick={() => { if (!selected) return; onSelectPreset(selected); if (makeDefault) { const option = RESIDENTIAL_TEMPLATE_OPTIONS.find(o => o.id === selected); if (option) writeDefaultResidentialPreset(option.id); } setPanel(null); }}>इस proposal में लगाएँ</button></>}
          <button type="button" className={`${button} w-full`} onClick={() => setPanel(null)}>Builder पर वापस जाएँ</button>
        </footer>
      </div>
    </dialog>}
  </>;
}
