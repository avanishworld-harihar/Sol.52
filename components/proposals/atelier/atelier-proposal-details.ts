import type { ProposalBillMonth, ProposalData } from "@/lib/proposal-data";
import { buildEmiTable } from "@/lib/proposal-deck-helpers";
import { MONTH_KEYS, normalizeBillMonthToKey, type PremiumProposalPptInput } from "@/lib/proposal-ppt";
import type { PricingLineItem } from "@/lib/proposal-pricing-lines";

export function atelierBillOtherCharges(row: ProposalBillMonth): number {
  return (Math.round(row.netInr * 100) - Math.round(row.energyInr * 100) - Math.round(row.fixedInr * 100)) / 100;
}

export function atelierBillTotals(rows: ProposalBillMonth[]) {
  const totals = rows.reduce((total, row) => ({
    units: total.units + row.units,
    netPaise: total.netPaise + Math.round(row.netInr * 100),
  }), { units: 0, netPaise: 0 });
  return { units: totals.units, netInr: totals.netPaise / 100 };
}

export function atelierBillRows(months: ProposalBillMonth[], input?: PremiumProposalPptInput | null) {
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

export function atelierFinancing(quote: ProposalData["economics"], input?: PremiumProposalPptInput | null) {
  const settings = input?.residentialConfig?.financing;
  if (settings?.enabled === false || quote.grossInr <= 0) return null;

  const rate = settings?.interestRatePct ?? input?.financeOption?.interestRatePct;
  if (rate == null || !Number.isFinite(rate) || rate < 0) return null;

  // Quote net cost is after the estimated subsidy. Model the loan before subsidy approval.
  const costBeforeSubsidy = Math.max(0, quote.netInr + quote.subsidyInr);
  const downPayment = Math.min(costBeforeSubsidy, Math.max(0, settings?.downPaymentInr ?? 0));
  const principal = costBeforeSubsidy - downPayment;
  const selected = settings?.selectedTenureYears ?? input?.financeOption?.selectedTenureYears;
  const terms = settings?.tenuresYears ?? input?.financeOption?.tenuresYears;
  const tenures = [...new Set([...(terms?.length ? terms : [3, 5, 7]), ...(selected ? [selected] : [])])]
    .filter((years) => Number.isInteger(years) && years >= 1 && years <= 20)
    .sort((a, b) => a - b);

  return {
    rate,
    principal,
    downPayment,
    selected,
    rows: principal > 0 ? buildEmiTable(principal, rate, tenures) : [],
  };
}

export function atelierProtectionLines(lines: PricingLineItem[] = []) {
  const lightning = lines.filter((line) => line.quantity > 0 && (
    line.catalog_category === "lightning_arrester" ||
    /\blightning\s+(?:protection|arrest[eo]r|rod)\b|^la$/i.test(line.label.trim())
  ));
  const earthing = lines.filter((line) => line.quantity > 0 && !lightning.includes(line) &&
    (line.kind === "earthing" || line.catalog_category === "earthing" || /\b(?:earthing|grounding)\b/i.test(line.label)));
  return { earthing, lightning };
}
