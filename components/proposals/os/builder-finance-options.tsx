"use client";

import { NumericTextInput } from "@/components/ui/numeric-text-input";
import { PROPOSAL_LOAN_TENURES, type resolveProposalFinance } from "@/lib/proposal-financing";

type Settings = ReturnType<typeof resolveProposalFinance>;

export function BuilderFinanceOptions({ settings, onChange, maxRate = 30 }: {
  settings: Settings;
  onChange: (patch: Pick<Settings, "enabled" | "interestRatePct" | "selectedTenureYears">) => void;
  maxRate?: number;
}) {
  const selected = PROPOSAL_LOAN_TENURES.find((years) => years === settings.selectedTenureYears);
  return (
    <section aria-label="Proposal financing" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-3 py-2 text-sm">
      <label className="flex min-h-9 items-center gap-2 font-semibold">
        <input type="checkbox" checked={settings.enabled} onChange={(event) =>
          onChange({ ...settings, enabled: event.target.checked })} />
        Show EMI in proposal
      </label>
      {settings.enabled && (
        <>
          <label className="flex items-center gap-2">
            Annual interest
            <NumericTextInput value={settings.interestRatePct} aria-label="Annual interest rate percent" live
              onValueChange={(value) => {
                if (value != null && value <= maxRate && value !== settings.interestRatePct) {
                  onChange({ ...settings, interestRatePct: value });
                }
              }}
              className="h-9 w-16 rounded-md border bg-background px-2 tabular-nums" /> %
          </label>
          <div role="group" aria-label="Preferred tenure" className="flex gap-1">
            {PROPOSAL_LOAN_TENURES.map((years) => (
              <button type="button" key={years} aria-pressed={selected === years}
                onClick={() => onChange({ ...settings, selectedTenureYears: years })}
                className="rounded-md border px-2 py-1.5 text-xs font-medium aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-900">
                {years} yr
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
