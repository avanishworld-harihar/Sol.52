"use client";

import type { BlockRenderContext } from "@/lib/proposal-block-context";
import { ProposalJourneySection } from "@/components/proposal/proposal-journey";
import { FinanceComparison } from "@/components/proposals/_shared/finance-comparison";

type Props = Pick<BlockRenderContext, "summary" | "lang" | "darkMode" | "commercialConfig">;

export function BlockCommercialFinancing({ summary, lang, commercialConfig }: Props) {
  if (!summary.financing?.rows.length) return null;
  return (
    <ProposalJourneySection id="commercial-financing">
      <FinanceComparison finance={summary.financing} isHi={lang === "hi"}
        lender={commercialConfig?.financing?.lenderLabel?.trim()} showRepayment />
    </ProposalJourneySection>
  );
}
