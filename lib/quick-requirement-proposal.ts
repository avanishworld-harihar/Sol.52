import { emptyMonthlyUnits } from "@/lib/bill-parse";
import { equipmentManufacturerKey, resolveInverterProfile, resolveModuleProfile } from "@/lib/equipment-library";
import { proposalInverterPhase } from "@/lib/equipment-engineering";
import { getEquipmentLibrary } from "@/lib/equipment-library-store";
import { getInstallerRateCard } from "@/lib/installer-rate-card-store";
import { buildProposalEquipmentSnapshot, getProposalEquipmentBasis } from "@/lib/proposal-equipment-snapshot";
import { defaultLineItemsFromSeed } from "@/lib/proposal-pricing-lines";
import type { ProposalPricingInsert } from "@/lib/proposal-pricing-merge";
import {
  applyResidentialFlagsToLayout,
  normalizeResidentialConfig,
} from "@/lib/residential-proposal-config";
import { buildResidentialConfigForQuickQuote } from "@/lib/requirement-size-presets";
import { residentialCostBreakdown } from "@/lib/residential-deck-helpers";
import { syncResidentialSolarToLineItems } from "@/lib/residential-solar-engine";
import type { PremiumProposalPptInput } from "@/lib/proposal-ppt";
import { summarizeProposalDeck } from "@/lib/proposal-ppt";
import { getPresetDefaultLayout, type ProposalPresetId } from "@/lib/proposal-preset-engine";
import type { SalesPremiumStyleId } from "@/lib/sales-premium-styles";
import { applyConnectionPhaseSelection, type ConnectionPhase } from "@/lib/connection-phase-pricing";
import { templateCustomerName } from "@/lib/duplicate-proposal";
import { anonymousQuickQuoteCustomerName } from "@/lib/proposal-customer-placeholder";
import type { ResidentialProposalConfig } from "@/lib/residential-requirements-schema";

export type QuickRequirementProposalPayload = {
  kw: number;
  customerName?: string;
  presetId?: ProposalPresetId;
  salesPremiumStyle?: SalesPremiumStyleId;
  galleryThemeKey?: string;
  leadId?: string | null;
  connectionPhase?: ConnectionPhase;
  financing?: ResidentialProposalConfig["financing"];
};

export type QuickRequirementProposalBuild = {
  pptInput: PremiumProposalPptInput;
  summary: ReturnType<typeof summarizeProposalDeck>;
  residentialConfig: ResidentialProposalConfig;
  pricingInsert: ProposalPricingInsert;
  presetId: ProposalPresetId;
};

export async function buildQuickRequirementProposal(
  input: QuickRequirementProposalPayload
): Promise<QuickRequirementProposalBuild> {
  const kw = Math.max(0.5, Math.min(10000, Number(input.kw) || 5));
  const presetId = input.presetId ?? "residential_zenith";
  const rateCard = await getInstallerRateCard();
  const catalog = rateCard?.residentialCatalog ?? null;

  let residentialConfig = buildResidentialConfigForQuickQuote(kw, catalog);
  if (input.financing) {
    residentialConfig = { ...residentialConfig, financing: input.financing };
  }
  if (input.connectionPhase === "three_phase" || input.connectionPhase === "single_phase") {
    residentialConfig = applyConnectionPhaseSelection(residentialConfig, input.connectionPhase);
  }
  const breakdown = residentialCostBreakdown(residentialConfig);
  const customerName = (input.customerName?.trim() || anonymousQuickQuoteCustomerName()).slice(0, 120);

  const baseLayout = getPresetDefaultLayout(presetId);
  const proposalLayout = applyResidentialFlagsToLayout(baseLayout, residentialConfig);

  const pptInput: PremiumProposalPptInput = {
    customerName,
    location: "",
    systemKw: residentialConfig.solar.plantCapacityKw,
    yearlyBill: 0,
    afterSolar: 0,
    saving: 0,
    paybackYears: 0,
    monthlyUnits: emptyMonthlyUnits(),
    dataSource: "requirement",
    grossSystemCostInr: breakdown.grossInr,
    pmSuryaGharSubsidyInr: breakdown.subsidyInr,
    netCostInr: breakdown.netInr,
    commercialNetPayableInr: breakdown.netInr,
    residentialConfig: normalizeResidentialConfig(residentialConfig),
    proposalLayout,
    pricingSource: "rate_card",
    ...(input.galleryThemeKey
      ? { galleryThemeKey: input.galleryThemeKey }
      : presetId === "residential_zenith"
        ? { galleryThemeKey: "zenith" }
        : presetId === "residential_premium_luxe"
          ? { galleryThemeKey: "luxe" }
          : presetId === "residential_luxe_noir"
            ? { galleryThemeKey: "luxe_noir" }
            : presetId === "residential_blueprint"
              ? { galleryThemeKey: "blueprint" }
              : presetId === "residential_quantum"
                ? { galleryThemeKey: "quantum" }
                : presetId === "residential_emerald"
                  ? { galleryThemeKey: "emerald" }
                : presetId === "residential_lumina"
                  ? { galleryThemeKey: "lumina" }
                : presetId === "residential_sienna"
                  ? { galleryThemeKey: "sienna" }
                  : presetId === "residential_khadi"
                    ? { galleryThemeKey: "khadi" }
                  : presetId === "residential_jaali"
                    ? { galleryThemeKey: "jaali" }
                  : presetId === "residential_voltaic"
                    ? { galleryThemeKey: "voltaic" }
                  : presetId === "residential_executive"
                  ? { galleryThemeKey: "golden" }
                  : {}),
  };

  const summary = summarizeProposalDeck(pptInput);
  const library = await getEquipmentLibrary();
  const saved = catalog?.equipmentDefaults?.equipmentSelection;
  if (saved) {
    const basis = getProposalEquipmentBasis(pptInput, summary);
    const inverterPhase = proposalInverterPhase(basis.targetAcKw) == null && input.connectionPhase == null
      ? saved.inverterPhase
      : undefined;
    const requiredPhase = inverterPhase ?? basis.inverter.phase;
    const moduleProfile = resolveModuleProfile(library, {
      ...basis.module, catalogId: saved.moduleCatalogId, model: saved.moduleModel,
    });
    const inverterProfile = resolveInverterProfile(library, {
      ...basis.inverter, phase: requiredPhase, catalogId: saved.inverterCatalogId, model: saved.inverterModel,
    });
    const savedModuleMatches = (saved.moduleCatalogId || saved.moduleModel) &&
      (!saved.moduleCatalogId || saved.moduleCatalogId === moduleProfile.id) &&
      library.modules.some((entry) => entry.id === moduleProfile.id) &&
      moduleProfile.watt === basis.module.watt &&
      equipmentManufacturerKey(moduleProfile.manufacturer) === equipmentManufacturerKey(basis.module.manufacturer);
    const savedInverterMatches = (saved.inverterCatalogId || saved.inverterModel) &&
      (!saved.inverterCatalogId || saved.inverterCatalogId === inverterProfile.id) &&
      library.inverters.some((entry) => entry.id === inverterProfile.id) &&
      Math.abs(inverterProfile.ratedAcKw - basis.inverter.ratedAcKw) < 0.001 &&
      (!requiredPhase || inverterProfile.phase === requiredPhase) &&
      equipmentManufacturerKey(inverterProfile.manufacturer) === equipmentManufacturerKey(basis.inverter.manufacturer);
    if (savedModuleMatches || savedInverterMatches || inverterPhase) {
      residentialConfig = {
        ...residentialConfig,
        equipmentSelection: {
          inverterPhase,
          ...(savedModuleMatches ? { moduleCatalogId: moduleProfile.id, moduleModel: moduleProfile.model } : {}),
          ...(savedInverterMatches ? { inverterCatalogId: inverterProfile.id, inverterModel: inverterProfile.model } : {}),
        },
      };
      pptInput.residentialConfig = normalizeResidentialConfig(residentialConfig);
    }
  }
  pptInput.equipmentEngineeringSnapshot = buildProposalEquipmentSnapshot(pptInput, summary, library);
  const grossWithPhase = breakdown.grossInr + breakdown.phaseSurchargeInr;
  const w = Math.round(residentialConfig.solar.plantCapacityKw * 1000);
  const pricePerWatt = w > 0 ? Math.round((breakdown.grossInr / w) * 10000) / 10000 : 0;

  const seedLines = defaultLineItemsFromSeed({
    hardware_inr: grossWithPhase,
    installation_inr: 0,
    structure_inr: 0,
    subsidy_inr: breakdown.subsidyInr,
    discount_inr: breakdown.discountInr,
    panelBrandHint: residentialConfig.solar.brand,
  });
  const line_items = syncResidentialSolarToLineItems(residentialConfig.solar, seedLines);

  const pricingInsert: ProposalPricingInsert = {
    proposal_id: "",
    system_kw: residentialConfig.solar.plantCapacityKw,
    price_per_watt_inr: pricePerWatt,
    hardware_inr: grossWithPhase,
    installation_inr: 0,
    structure_inr: 0,
    subsidy_inr: breakdown.subsidyInr,
    discount_inr: breakdown.discountInr,
    final_amount_inr: breakdown.netInr,
    manual_final_override: false,
    line_items,
  };

  return {
    pptInput,
    summary,
    residentialConfig,
    pricingInsert,
    presetId,
  };
}
