"use client";

/**
 * BuilderStageBar — 4-stage visual progress indicator for the proposal builder.
 *
 * Stages reflect the logical flow of building a proposal:
 *   ① Client     — select/enter customer info
 *   ② Energy     — upload bills or enter monthly units
 *   ③ System     — review solar sizing & override if needed
 *   ④ Proposal   — set language, preview, generate & send
 *
 * The bar is VISUAL only — it does not gate sections. Clicking a stage
 * smoothly scrolls to the corresponding form anchor. This keeps backward
 * compatibility with the existing builder logic.
 */

import { useEffect, useState } from "react";

import {
  BarChart2,
  CheckCircle2,
  ClipboardList,
  FileText,
  LayoutGrid,
  User,
  Zap,
} from "lucide-react";

export type BuilderStage = {
  id: string;
  number: number;
  label: string;
  subLabel: string;
  icon: React.ReactNode;
  anchor: string;
};

export const COMMERCIAL_REQUIREMENT_STAGES: BuilderStage[] = [
  {
    id: "client",
    number: 1,
    label: "Client",
    subLabel: "Customer",
    icon: <User className="h-3.5 w-3.5" />,
    anchor: "step-1-anchor",
  },
  {
    id: "requirement",
    number: 2,
    label: "Requirement",
    subLabel: "Need & sizing",
    icon: <ClipboardList className="h-3.5 w-3.5" />,
    anchor: "step-2-anchor",
  },
  {
    id: "workspace",
    number: 3,
    label: "Workspace",
    subLabel: "Configure",
    icon: <LayoutGrid className="h-3.5 w-3.5" />,
    anchor: "step-workspace-anchor",
  },
  {
    id: "proposal",
    number: 4,
    label: "Proposal",
    subLabel: "Generate",
    icon: <FileText className="h-3.5 w-3.5" />,
    anchor: "step-4-anchor",
  },
];

export const REQUIREMENT_STAGES: BuilderStage[] = [
  { id: "client", number: 1, label: "ग्राहक की जरूरत", subLabel: "Customer & requirement", icon: <User />, anchor: "step-1-anchor" },
  { id: "system", number: 2, label: "Solar system", subLabel: "Panels & inverter", icon: <Zap />, anchor: "step-3-anchor" },
  { id: "proposal", number: 3, label: "तैयार करें", subLabel: "Preview & generate", icon: <FileText />, anchor: "step-4-anchor" },
];

const STAGES: BuilderStage[] = [
  {
    id: "client",
    number: 1,
    label: "Client",
    subLabel: "Customer info",
    icon: <User className="h-3.5 w-3.5" />,
    anchor: "step-1-anchor",
  },
  {
    id: "energy",
    number: 2,
    label: "Energy",
    subLabel: "Bills & usage",
    icon: <BarChart2 className="h-3.5 w-3.5" />,
    anchor: "step-2-anchor",
  },
  {
    id: "system",
    number: 3,
    label: "System",
    subLabel: "Solar sizing",
    icon: <Zap className="h-3.5 w-3.5" />,
    anchor: "step-3-anchor",
  },
  {
    id: "proposal",
    number: 4,
    label: "Proposal",
    subLabel: "Generate & send",
    icon: <FileText className="h-3.5 w-3.5" />,
    anchor: "step-4-anchor",
  },
];

type Props = {
  /** 0-based index of the currently active stage (optional — for future scroll-sync). */
  activeStageIndex?: number;
  /** Which stages have sufficient data (0-based indices). */
  completedStages?: number[];
  /** Override default residential stages (e.g. commercial requirement flow). */
  stages?: BuilderStage[];
};

function scrollToAnchor(anchor: string) {
  if (typeof window === "undefined") return;
  const el = document.getElementById(anchor);
  if (el) {
    el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
}

export function BuilderStageBar({
  activeStageIndex = 0,
  completedStages = [],
  stages: stagesOverride,
}: Props) {
  const [visibleStage, setVisibleStage] = useState(activeStageIndex);
  const completedSet = new Set(completedStages);
  const stages = stagesOverride ?? STAGES;

  useEffect(() => {
    const update = () => {
      let next = 0;
      stages.forEach((stage, index) => {
        const el = document.getElementById(stage.anchor);
        if (el && el.getBoundingClientRect().top <= 220) next = index;
      });
      setVisibleStage(next);
    };
    document.addEventListener("scroll", update, { capture: true, passive: true });
    update();
    return () => document.removeEventListener("scroll", update, true);
  }, [stages]);

  return (
    <nav aria-label="Proposal sections"
      className="sticky top-2 z-20 mb-5 overflow-x-auto"
    >
      <div className="flex items-stretch gap-0 rounded-2xl border border-slate-200/80 bg-white p-1 shadow-sm backdrop-blur-sm dark:border-slate-700/60 dark:bg-slate-800 sm:min-w-0">
        {stages.map((stage, i) => {
          const isActive = i === visibleStage;
          const isDone = completedSet.has(i);
          const isLast = i === stages.length - 1;

          return (
            <div key={stage.id} className="flex min-w-0 flex-1 items-center">
              <button
                type="button"
                aria-current={isActive ? "step" : undefined}
                onClick={() => { setVisibleStage(i); scrollToAnchor(stage.anchor); }}
                className={`group flex w-full flex-col items-center justify-center gap-1 min-h-12 rounded-xl px-1 sm:flex-row sm:gap-2 py-2 text-left transition-all sm:px-4 sm:py-2.5 ${
                  isActive
                    ? "bg-teal-700 text-white shadow-sm dark:bg-teal-700 dark:text-white"
                    : isDone
                      ? "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700/50"
                      : "text-slate-600 hover:bg-slate-50 dark:text-slate-500 dark:hover:bg-slate-700/30"
                }`}
              >
                {/* Step circle / check */}
                <div
                  className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-all ${
                    isActive
                      ? "bg-white/20 text-white dark:bg-slate-900/20 dark:text-white"
                      : isDone
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                        : "bg-slate-100 text-slate-400 dark:bg-slate-700 dark:text-slate-500"
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    stage.number
                  )}
                </div>

                {/* Label */}
                <div className="block">
                  <p className={`text-xs font-bold leading-none ${isActive ? "text-white" : ""}`}>
                    {stage.label}
                  </p>
                  <p
                    className={`hidden sm:block mt-0.5 text-[10px] leading-none ${
                      isActive ? "text-white/70 dark:text-white/80" : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {stage.subLabel}
                  </p>
                </div>
                {/* Mobile: icon only */}
                <span className="hidden">{stage.icon}</span>
              </button>

              {/* Connector line between stages */}
              {!isLast && (
                <div className={`hidden h-px w-2 flex-shrink-0 lg:block ${isDone ? "bg-emerald-300 dark:bg-emerald-700" : "bg-slate-200 dark:bg-slate-700"}`} />
              )}
            </div>
          );
        })}

      </div>
    </nav>
  );
}
