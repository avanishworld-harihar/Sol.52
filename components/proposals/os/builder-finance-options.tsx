"use client";

import { buildEmiTable } from "@/lib/proposal-deck-helpers";
import { NumericTextInput } from "@/components/ui/numeric-text-input";
import { PROPOSAL_LOAN_TENURES, type resolveProposalFinance } from "@/lib/proposal-financing";

type Settings = ReturnType<typeof resolveProposalFinance>;

export function BuilderFinanceOptions({ settings, onChange, maxRate = 30, disabled = false, principalInr }: {
  settings: Settings;
  onChange: (patch: Pick<Settings, "enabled" | "interestRatePct" | "selectedTenureYears">) => void;
  maxRate?: number;
  disabled?: boolean;
  principalInr?: number;
}) {
  const selected = PROPOSAL_LOAN_TENURES.find((years) => years === settings.selectedTenureYears);
  const rows = settings.enabled && principalInr && principalInr > 0
    ? buildEmiTable(principalInr, settings.interestRatePct, [...PROPOSAL_LOAN_TENURES])
    : [];
  const inr = (amount: number) => "₹" + amount.toLocaleString("en-IN");
  return (
    <section aria-label="Proposal financing" className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-3 py-2 text-sm">
      <label className="flex min-h-9 items-center gap-2 font-semibold">
        <input type="checkbox" checked={settings.enabled} disabled={disabled} onChange={(event) =>
          onChange({ ...settings, enabled: event.target.checked })} />
        Show EMI in proposal
      </label>
      <label className="flex items-center gap-2">
        Annual interest
        <NumericTextInput value={settings.interestRatePct} aria-label="Annual interest rate percent" disabled={disabled} live
          onValueChange={(value) => {
            if (value != null && value <= maxRate && value !== settings.interestRatePct) {
              onChange({ ...settings, interestRatePct: value });
            }
          }}
          className="h-9 w-16 rounded-md border bg-background px-2 tabular-nums" /> %
      </label>
      <div role="group" aria-label="Preferred tenure" className="flex gap-1">
        {PROPOSAL_LOAN_TENURES.map((years) => (
          <button type="button" key={years} aria-pressed={selected === years} disabled={disabled}
            onClick={() => onChange({ ...settings, selectedTenureYears: years })}
            className="rounded-md border px-2 py-1.5 text-xs font-medium aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-900">
            {years} yr
          </button>
        ))}
      </div>
      {rows.length > 0 && principalInr != null && (
        <div className="w-full border-t pt-3">
          <p className="mb-2 font-semibold">Estimated loan amount {inr(principalInr)}</p>
          <table className="w-full text-left text-xs tabular-nums sm:text-sm">
            <thead className="text-muted-foreground"><tr><th scope="col">Tenure</th><th scope="col">Monthly EMI</th><th scope="col">Total interest</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.tenureYears} className={row.tenureYears === selected ? "bg-teal-50 font-semibold text-teal-950 dark:bg-teal-950 dark:text-teal-100" : "border-t"}>
              <th scope="row" className="py-2 font-medium">{row.tenureYears} years</th><td>{inr(row.monthlyEmi)}</td><td>{inr(row.totalInterest)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
