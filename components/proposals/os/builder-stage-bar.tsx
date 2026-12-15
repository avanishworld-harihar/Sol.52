"use client";

export const PROPOSAL_BUILDER_STEPS = ["Customer & site", "System", "Price & finance", "Review & share"] as const;

export function BuilderStageBar({ step, onChange }: { step: number; onChange: (step: number) => void }) {
  return (
    <nav aria-label="Proposal sections" className="mb-4 grid grid-cols-4 gap-1 rounded-xl border bg-card p-1">
      {PROPOSAL_BUILDER_STEPS.map((label, index) => (
        <button key={label} type="button" aria-current={index === step ? "step" : undefined}
          onClick={() => onChange(index)} className="min-h-12 rounded-lg px-1 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted aria-[current=step]:bg-teal-700 aria-[current=step]:text-white sm:px-3 sm:text-sm">
          <span className="block text-xs sm:mr-2 sm:inline">{index + 1}</span>{label}
        </button>
      ))}
    </nav>
  );
}
