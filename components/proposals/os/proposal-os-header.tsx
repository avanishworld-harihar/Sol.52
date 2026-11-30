"use client";

/**
 * ProposalOSHeader — branded builder header for the Proposal Operating System.
 *
 * Replaces the generic WorkspacePageHero on the proposal builder page.
 * Communicates:
 *   - The "Proposal OS" brand with a dynamic gradient icon
 *   - The currently selected preset (as a colored badge)
 *   - A way to change the preset without losing work
 *   - Customer context if already selected
 */

import { motion } from "framer-motion";
import { Building2, ChevronRight, CircuitBoard, Droplets, Flame, Gem, Grid3x3, LayoutTemplate, RefreshCw, Sparkles, Sun, Zap } from "lucide-react";
import type { ProposalPresetId } from "@/lib/proposal-preset-engine";
import { PresenceStack } from "@/components/workspace/presence-stack";

type Props = {
  presetId: ProposalPresetId | null;
  onChangePreset: () => void;
  customerName?: string;
};

type PresetMeta = {
  icon: React.ReactNode;
  label: string;
  description: string;
  pillClass: string;
  dotClass: string;
};

const PRESET_META: Record<ProposalPresetId, PresetMeta> = {
  residential_executive: {
    icon: <Sparkles className="h-4 w-4" />,
    label: "Golden",
    description: "Champagne gold editorial · Executive Premium",
    pillClass:
      "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-500/30 dark:bg-violet-900/20 dark:text-violet-300",
    dotClass: "bg-violet-400",
  },
  residential_zenith: {
    icon: <Zap className="h-4 w-4" />,
    label: "Zenith",
    description: "Midnight Onyx · Champagne Gold · Tier-1 BOM",
    pillClass:
      "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-900/20 dark:text-blue-300",
    dotClass: "bg-blue-500",
  },
  residential_premium_luxe: {
    icon: <Gem className="h-4 w-4" />,
    label: "Atelier",
    description: "Industrial Minimalist · Charcoal & Burnt Orange · Print PDF",
    pillClass:
      "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-900/20 dark:text-amber-200",
    dotClass: "bg-amber-500",
  },
  residential_luxe_noir: {
    icon: <Gem className="h-4 w-4" />,
    label: "Premium Luxe",
    description: "Dark cinematic gold · Engineering telemetry · Peak yield",
    pillClass:
      "border-yellow-200 bg-neutral-900 text-yellow-200 dark:border-yellow-500/40 dark:bg-neutral-950 dark:text-yellow-200",
    dotClass: "bg-[#D4AF37]",
  },
  residential_blueprint: {
    icon: <LayoutTemplate className="h-4 w-4" />,
    label: "Canvas",
    description: "Investment Blueprint · Evidence cards · Wealth curve",
    pillClass:
      "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/30 dark:bg-sky-900/20 dark:text-sky-200",
    dotClass: "bg-sky-600",
  },
  residential_quantum: {
    icon: <Zap className="h-4 w-4" />,
    label: "Quantum",
    description: "Cinematic Neo-Glass · HUD telemetry · Capital terminal",
    pillClass:
      "border-cyan-200 bg-slate-900 text-cyan-200 dark:border-cyan-500/40 dark:bg-slate-950 dark:text-cyan-200",
    dotClass: "bg-cyan-400",
  },
  residential_emerald: {
    icon: <Gem className="h-4 w-4" />,
    label: "Emerald",
    description: "Split-folio · Deep Forest & Champagne Gold",
    pillClass:
      "border-emerald-200 bg-emerald-950 text-amber-200 dark:border-emerald-500/40 dark:bg-[#022C22] dark:text-[#D4AF37]",
    dotClass: "bg-[#D4AF37]",
  },
  residential_lumina: {
    icon: <Sun className="h-4 w-4" />,
    label: "Lumina",
    description: "Clean light app UI · hero photo · trust-green cards",
    pillClass:
      "border-emerald-200 bg-slate-50 text-slate-900 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-300",
    dotClass: "bg-[#10B981]",
  },
  residential_sienna: {
    icon: <Flame className="h-4 w-4" />,
    label: "Sienna",
    description: "Laterite Folio · bone paper · laterite spine · indigo drawings",
    pillClass:
      "border-[#c9a090] bg-[#f1e8d9] text-[#9c3b24] dark:border-[#9c3b24]/40 dark:bg-[#241812] dark:text-[#e8c4a0]",
    dotClass: "bg-[#9c3b24]",
  },
  residential_khadi: {
    icon: <Droplets className="h-4 w-4" />,
    label: "Khadi",
    description: "Cloth-press · indigo dye band · madder stamps · khadi paper",
    pillClass:
      "border-[#234e8c]/30 bg-[#f3eadc] text-[#234e8c] dark:border-[#234e8c]/50 dark:bg-[#1a2744] dark:text-[#e8c4a0]",
    dotClass: "bg-[#234e8c]",
  },
  residential_jaali: {
    icon: <Grid3x3 className="h-4 w-4" />,
    label: "Jaali",
    description: "Haveli courtyard · sandstone wall · brass jali lattice",
    pillClass:
      "border-[#b08d3e]/40 bg-[#ead9c1] text-[#3a3228] dark:border-[#b08d3e]/50 dark:bg-[#2a2118] dark:text-[#ead9c1]",
    dotClass: "bg-[#b08d3e]",
  },
  residential_voltaic: {
    icon: <CircuitBoard className="h-4 w-4" />,
    label: "Voltaic",
    description: "Engineering dossier · drawing sheets · SLD · part-by-part BOM",
    pillClass:
      "border-[#0a2e52]/30 bg-[#e4eef6] text-[#0a2e52] dark:border-[#5fc8f5]/40 dark:bg-[#06203a] dark:text-[#7fd8ff]",
    dotClass: "bg-[#0a2e52]",
  },
  commercial_executive: {
    icon: <Building2 className="h-4 w-4" />,
    label: "Commercial",
    description: "C&I Executive · Hotel / Hospital / Industry segments",
    pillClass:
      "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/30 dark:bg-sky-900/20 dark:text-sky-200",
    dotClass: "bg-sky-500",
  },
  commercial_ht: {
    icon: <Zap className="h-4 w-4" />,
    label: "HT-Commercial",
    description: "HT industrial · kVAh / ToD / PF · Section 32 AD",
    pillClass:
      "border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-900/20 dark:text-indigo-200",
    dotClass: "bg-indigo-600",
  },
};

export function ProposalOSHeader({ presetId, onChangePreset, customerName }: Props) {
  const meta = presetId ? PRESET_META[presetId] : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="mb-4 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between"
    >
      {/* Left: wordmark + preset badge */}
      <div className="flex items-center gap-3">
        {/* Proposal OS icon */}
        <div className="relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-teal-700 shadow-sm">
          <Zap className="h-5 w-5 text-white" />
          <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-400 dark:border-slate-900" />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-lg">
              Proposal workspace
            </h1>
            {/* Breadcrumb arrow if customer selected */}
            {customerName && (
              <>
                <ChevronRight className="h-4 w-4 text-slate-400" />
                <span className="max-w-[140px] truncate text-sm font-semibold text-slate-700 dark:text-slate-300 sm:max-w-[200px]">
                  {customerName}
                </span>
              </>
            )}
          </div>

          {/* Preset badge */}
          {meta ? (
            <div className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.pillClass}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
              {meta.icon}
              <span>{meta.label}</span>
              <span className="text-[10px] font-normal opacity-70">·</span>
              <span className="hidden text-[10px] font-normal opacity-70 sm:inline">{meta.description}</span>
            </div>
          ) : (
            <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
              No preset selected
            </div>
          )}
        </div>
      </div>

      {/* Right: presence stack + change preset button */}
      <div className="flex self-start items-center gap-3">
        {/* Wave 4 P9 — who else is in the builder */}
        <PresenceStack proposalId="builder" />
        <button
          type="button"
          onClick={onChangePreset}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          <RefreshCw className="h-3 w-3" />
          Change type
        </button>
      </div>
    </motion.div>
  );
}
