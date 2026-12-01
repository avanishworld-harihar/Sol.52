import type { ProposalBillMonth } from "@/lib/proposal-data/types";
import { MONTH_KEYS, normalizeBillMonthToKey, type PremiumProposalPptInput } from "@/lib/proposal-ppt";

export function billOtherCharges(row: ProposalBillMonth): number {
  return (Math.round(row.netInr * 100) - Math.round(row.energyInr * 100) - Math.round(row.fixedInr * 100)) / 100;
}

export function billDisplayTotals(rows: ProposalBillMonth[]) {
  const totals = rows.reduce((total, row) => ({
    units: total.units + row.units,
    netPaise: total.netPaise + Math.round(row.netInr * 100),
  }), { units: 0, netPaise: 0 });
  return { units: totals.units, netInr: totals.netPaise / 100 };
}

export function billDisplayRows(months: ProposalBillMonth[], input?: PremiumProposalPptInput | null) {
  const isoMonth = input?.billMonth?.trim().match(/^\d{4}-(0[1-9]|1[0-2])(?:-|$)/);
  const reference = isoMonth ? MONTH_KEYS[Number(isoMonth[1]) - 1] : normalizeBillMonthToKey(input?.billMonth);
  return months.map((row) => {
    const key = row.monthKey ?? normalizeBillMonthToKey(row.label);
    const audit = key ? input?.monthlyAuditOverrides?.[key] : undefined;
    const actual = key ? input?.monthlyBillActuals?.[key] : undefined;
    const isReference = key != null && key === reference;
    const recordedNet = audit?.netPayableInr ?? actual ?? (isReference ? input?.currentMonthBillAmountInr : null);
    const recorded = typeof recordedNet === "number" && Number.isFinite(recordedNet);

    return {
      ...row,
      units: audit?.units ?? row.units,
      energyInr: audit?.energyInr ?? (isReference ? input?.billEnergyChargesInr : undefined) ?? row.energyInr,
      fixedInr: audit?.fixedInr ?? (isReference ? input?.billFixedChargeInr : undefined) ?? row.fixedInr,
      fppasInr: audit?.fppasInr ?? (isReference ? input?.billFppasInr : undefined) ?? row.fppasInr,
      netInr: recorded ? recordedNet : row.netInr,
      recordedTotal: recorded,
    };
  }).filter((row) => row.units > 0 || row.netInr !== 0 || row.recordedTotal);
}
