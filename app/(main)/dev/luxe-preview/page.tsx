"use client";

/**
 * Local Atelier preview using the same inputs and data adapter as Proposal Builder.
 */

import { AtelierRenderer } from "@/components/proposals/atelier/atelier-renderer";
import { ProposalPageFit } from "@/components/proposals/_shared/proposal-page-fit";
import { buildProposalData } from "@/lib/proposal-data";
import { summarizeProposalDeck, type PremiumProposalPptInput } from "@/lib/proposal-ppt";
import { defaultResidentialConfig } from "@/lib/residential-proposal-config";

const config = defaultResidentialConfig(5);
const input: PremiumProposalPptInput = {
  customerName: "Rajesh Sharma",
  location: "Satna",
  state: "Madhya Pradesh",
  installerName: "Harihar Solar",
  installerContact: "hello@example.com",
  systemKw: 5,
  yearlyBill: 60000,
  afterSolar: 15000,
  saving: 45000,
  paybackYears: 5,
  monthlyUnits: { jan: 390, feb: 370, mar: 390, apr: 425, may: 520, jun: 510, jul: 490, aug: 480, sep: 450, oct: 430, nov: 390, dec: 410 },
  monthlyAuditOverrides: {
    jan: { netPayableInr: 3010, energyInr: 2660, fixedInr: 365, fppasInr: -35, electricityDutyInr: 20 },
  },
  dataSource: "bill",
  grossSystemCostInr: 300000,
  pmSuryaGharSubsidyInr: 78000,
  bankDetails: {
    accountName: "Sample installer account",
    accountNumber: "DEMO ACCOUNT",
    ifsc: "DEMO IFSC",
    branch: "Sample branch",
    upiId: "demo-only",
  },
  pricingLineItems: [
    { id: "preview-earthing", kind: "earthing", label: "Protective earthing", brand: "Sample make", quantity: 3, unit_rate_inr: 0, unit: "sets" },
    { id: "preview-la", kind: "custom", label: "Roof lightning arrester", brand: "Sample make", quantity: 1, unit_rate_inr: 0, unit: "set", catalog_category: "lightning_arrester" },
  ],
  residentialConfig: {
    ...config,
    solar: { ...config.solar, brand: "Waaree", brandId: undefined, watt: 580, plantCapacityKw: 5 },
    pricing: { ...config.pricing, connectionPhase: "single_phase" },
    inverterBrandOptions: [{ brand: "Sungrow" }],
    protectionBrands: { acdb: "Havells", dcdb: "Elmex" },
    financing: { enabled: true, interestRatePct: 9.5, selectedTenureYears: 5, tenuresYears: [3, 5, 7, 10], downPaymentInr: 40000 },
    equipmentSelection: { moduleCatalogId: "waaree-bin-08-580", inverterCatalogId: "sungrow-sg5-0rs-l" },
  },
};
const data = buildProposalData(input, summarizeProposalDeck(input), { generatedAt: "2026-11-30T06:00:00Z" });

export default function AtelierPreviewPage() {
  return (
    <div className="min-h-[100dvh] bg-[#E8EDF2]">
      <ProposalPageFit>
        <AtelierRenderer data={data} pptInput={input} billAuditBacked />
      </ProposalPageFit>
    </div>
  );
}
