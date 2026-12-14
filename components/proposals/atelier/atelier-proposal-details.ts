import type { ProposalData } from "@/lib/proposal-data";
import { buildProposalFinancing } from "@/lib/proposal-financing";
import type { PremiumProposalPptInput } from "@/lib/proposal-ppt";
import type { PricingLineItem } from "@/lib/proposal-pricing-lines";

export {
  billOtherCharges as atelierBillOtherCharges,
  billDisplayTotals as atelierBillTotals,
  billDisplayRows as atelierBillRows,
} from "@/lib/proposal-data/bill-display";

export function atelierFinancing(quote: ProposalData["economics"], input?: PremiumProposalPptInput | null) {
  const finance = quote.financing ?? buildProposalFinancing(input ?? {}, quote.netInr, quote.subsidyInr);
  return finance.rows.length
    ? { ...finance, rate: finance.interestRatePct, selected: finance.selectedTenureYears }
    : null;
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
