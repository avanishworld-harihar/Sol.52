import { buildEmiTable } from "@/lib/proposal-deck-helpers";
import type { PremiumProposalPptInput } from "@/lib/proposal-ppt";

export const PROPOSAL_LOAN_TENURES = [3, 5, 7, 10] as const;

type FinanceInput = Pick<PremiumProposalPptInput, "financeOption" | "residentialConfig" | "commercialConfig">;

export function resolveProposalFinance(input: FinanceInput) {
  const commercial = input.commercialConfig?.financing;
  const residential = input.residentialConfig?.financing;
  const active = commercial ?? residential;
  return {
    enabled: active?.enabled ?? input.financeOption?.enabled ?? !input.commercialConfig,
    interestRatePct: active?.interestRatePct ?? input.financeOption?.interestRatePct ?? (input.commercialConfig ? 9.5 : 7),
    selectedTenureYears: active?.selectedTenureYears ?? input.financeOption?.selectedTenureYears,
    tenuresYears: [...PROPOSAL_LOAN_TENURES],
    downPaymentInr: active?.downPaymentInr ?? 0,
  };
}

export function buildProposalFinancing(
  input: FinanceInput,
  netInr: number,
  subsidyInr: number,
  includeDownPayment = true,
) {
  const options = resolveProposalFinance(input);
  const beforeSubsidy = Math.max(0, netInr + subsidyInr);
  const downPayment = includeDownPayment ? Math.min(beforeSubsidy, Math.max(0, options.downPaymentInr)) : 0;
  const principal = beforeSubsidy - downPayment;
  return {
    ...options,
    beforeSubsidy: subsidyInr > 0,
    downPayment,
    principal,
    rows: options.enabled && principal > 0 ? buildEmiTable(principal, options.interestRatePct, options.tenuresYears) : [],
  };
}
