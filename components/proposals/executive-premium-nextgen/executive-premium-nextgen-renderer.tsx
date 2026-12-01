"use client";

import type { PremiumProposalPptInput, ProposalDeckSummary } from "@/lib/proposal-ppt";
import { ExecutivePremiumEditorialRenderer } from "@/components/proposals/executive-premium-editorial/executive-premium-editorial-renderer";
import type { EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";

export type ExecutivePremiumNextgenRendererProps = {
  proposalId: string;
  generatedAt: string;
  pptInput: PremiumProposalPptInput;
  summary: ProposalDeckSummary;
  siteImages?: string[];
  equipment?: EquipmentEngineeringSnapshot | null;
  monthlySolarWeights?: number[];
};

/**
 * Executive Premium — routes to Editorial Split-Page renderer (6-page HNI document).
 * Keeps export name for existing proposal routes and builder preview wiring.
 */
export function ExecutivePremiumNextgenRenderer({
  pptInput,
  summary,
  equipment,
  monthlySolarWeights,
}: ExecutivePremiumNextgenRendererProps) {
  return <ExecutivePremiumEditorialRenderer pptInput={pptInput} summary={summary} equipment={equipment} monthlySolarWeights={monthlySolarWeights} />;
}
