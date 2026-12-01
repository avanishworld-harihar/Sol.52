import type { ProposalData } from "@/lib/proposal-data";
import { buildEmiTable } from "@/lib/proposal-deck-helpers";
import type { PremiumProposalPptInput } from "@/lib/proposal-ppt";
import type { PricingLineItem } from "@/lib/proposal-pricing-lines";

export {
  billOtherCharges as atelierBillOtherCharges,
  billDisplayTotals as atelierBillTotals,
  billDisplayRows as atelierBillRows,
} from "@/lib/proposal-data/bill-display";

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
