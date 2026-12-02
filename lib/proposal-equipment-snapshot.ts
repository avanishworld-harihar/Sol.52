import { calculateEquipmentEngineering, EQUIPMENT_ENGINE_VERSION, proposalInverterPhase, type EquipmentEngineeringSnapshot, type SiteEngineeringInputs } from "@/lib/equipment-engineering";
import {
  BUILT_IN_EQUIPMENT_LIBRARY,
  equipmentManufacturerKey,
  equipmentModelKey,
  matchingInverterProfiles,
  resolveInverterProfile,
  resolveModuleProfile,
  type EquipmentLibrary,
} from "@/lib/equipment-library";
import type { PremiumProposalPptInput, ProposalDeckSummary } from "@/lib/proposal-ppt";
import { detectConnectionPhaseFromText } from "@/lib/connection-phase-pricing";

export type ProposalEquipmentBasis = {
  targetAcKw: number;
  servicePhase?: "single_phase" | "three_phase";
  siteInputs?: SiteEngineeringInputs;
  targetDcAcRatio?: number;
  moduleCountOverride?: number | null;
  module: Parameters<typeof resolveModuleProfile>[1];
  inverter: Parameters<typeof resolveInverterProfile>[1];
};

export function getProposalEquipmentBasis(
  pptInput: PremiumProposalPptInput,
  summary: ProposalDeckSummary
): ProposalEquipmentBasis {
  const config = pptInput.residentialConfig;
  const selection = config?.equipmentSelection;
  const panelRow = summary.bom.find((row) => /panel|module/i.test(row.title));
  const inverterRow = summary.bom.find((row) => /inverter/i.test(row.title));
  const moduleManufacturer =
    config?.solar?.brand?.trim() || panelRow?.brand?.split("/")[0]?.trim() || "Unspecified";
  const moduleWatt = summary.panelWatt ?? config?.solar?.watt ?? 540;
  const inverterManufacturer =
    config?.inverterBrandOptions?.[0]?.brand?.trim() ||
    inverterRow?.brand?.split("/")[0]?.trim() ||
    "Unspecified";
  const targetAcKw = summary.inverterKw ?? summary.systemKw;
  const servicePhase = config?.pricing?.connectionPhase ?? detectConnectionPhaseFromText(pptInput.customerProfile?.phase) ?? undefined;

  return {
    targetAcKw,
    servicePhase,
    siteInputs: config?.siteEngineering,
    targetDcAcRatio: selection?.targetDcAcRatio,
    moduleCountOverride: summary.panels > 0 ? summary.panels : config?.solar?.moduleCountOverride,
    module: {
      catalogId: selection?.moduleCatalogId,
      manufacturer: moduleManufacturer,
      model: selection?.moduleModel,
      watt: moduleWatt,
    },
    inverter: {
      catalogId: selection?.inverterCatalogId,
      manufacturer: inverterManufacturer,
      model: selection?.inverterModel,
      ratedAcKw: targetAcKw,
      phase: proposalInverterPhase(targetAcKw, selection?.inverterPhase ?? servicePhase),
    },
  };
}

export function buildProposalEquipmentSnapshot(
  pptInput: PremiumProposalPptInput,
  summary: ProposalDeckSummary,
  library: EquipmentLibrary = BUILT_IN_EQUIPMENT_LIBRARY,
  calculatedAt?: string
): EquipmentEngineeringSnapshot {
  return calculateProposalEquipmentBasis(getProposalEquipmentBasis(pptInput, summary), library, calculatedAt);
}

export function calculateProposalEquipmentBasis(
  basis: ProposalEquipmentBasis,
  library: EquipmentLibrary,
  calculatedAt?: string
): EquipmentEngineeringSnapshot {
  const moduleProfile = resolveModuleProfile(library, basis.module);
  const profiles = matchingInverterProfiles(library, basis.inverter);
  const calculate = (inverter: ReturnType<typeof resolveInverterProfile>) => calculateEquipmentEngineering({
    ...basis,
    module: moduleProfile,
    inverter,
    calculatedAt,
  });

  // Auto-pick a compatible model of the quoted make. An explicit compatible-by-nameplate
  // selection returns one candidate and is evaluated as-is, including failures.
  let firstDesign: EquipmentEngineeringSnapshot | undefined;
  let indicativeDesign: EquipmentEngineeringSnapshot | undefined;
  let usableDesign: EquipmentEngineeringSnapshot | undefined;
  for (const profile of profiles) {
    const design = calculate(profile);
    firstDesign ??= design;
    if (design.status === "verified") {
      usableDesign = design;
      break;
    }
    if (design.status === "indicative") indicativeDesign ??= design;
  }
  const snapshot = usableDesign ?? indicativeDesign ?? firstDesign ?? calculate(resolveInverterProfile(library, basis.inverter));
  const connectionPhaseUpgradeRequired = basis.servicePhase === "single_phase" && snapshot.inverter.phase === "three_phase";
  return {
    ...snapshot,
    proposalBasisKey: JSON.stringify(basis),
    connectionPhaseUpgradeRequired,
    warnings: connectionPhaseUpgradeRequired
      ? [...snapshot.warnings, "The quote uses a three-phase inverter. Confirm the customer's three-phase grid connection or upgrade with the DISCOM."]
      : snapshot.warnings,
  };
}

export function proposalEquipmentSnapshotMatchesBasis(
  snapshot: EquipmentEngineeringSnapshot,
  basis: ProposalEquipmentBasis
): boolean {
  const phase = proposalInverterPhase(basis.inverter.ratedAcKw, basis.inverter.phase);
  if (snapshot.engineVersion !== EQUIPMENT_ENGINE_VERSION || (phase && snapshot.inverter.phase !== phase)) return false;
  if (snapshot.proposalBasisKey) return snapshot.proposalBasisKey === JSON.stringify(basis);
  const matchesProfile = (
    profile: { id: string; manufacturer: string; model: string },
    selected: { catalogId?: string | null; manufacturer?: string | null; model?: string | null }
  ) => {
    if (selected.catalogId) return profile.id === selected.catalogId;
    const manufacturer = equipmentManufacturerKey(selected.manufacturer);
    return (!manufacturer || manufacturer === "unspecified" || equipmentManufacturerKey(profile.manufacturer) === manufacturer) &&
      (!selected.model || equipmentModelKey(profile.model) === equipmentModelKey(selected.model));
  };
  return (
    (basis.moduleCountOverride == null || snapshot.moduleCount === basis.moduleCountOverride) &&
    snapshot.module.watt === basis.module.watt &&
    Math.abs(snapshot.targetAcKw - basis.targetAcKw) < 0.001 &&
    matchesProfile(snapshot.module, basis.module) &&
    matchesProfile(snapshot.inverter, basis.inverter)
  );
}
