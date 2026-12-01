import { calculateEquipmentEngineering, EQUIPMENT_ENGINE_VERSION, type EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";
import {
  BUILT_IN_EQUIPMENT_LIBRARY,
  equipmentManufacturerKey,
  resolveInverterProfile,
  resolveModuleProfile,
  type EquipmentLibrary,
} from "@/lib/equipment-library";
import type { PremiumProposalPptInput, ProposalDeckSummary } from "@/lib/proposal-ppt";

type ProposalEquipmentBasis = {
  targetAcKw: number;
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

  return {
    targetAcKw: summary.inverterKw ?? summary.systemKw,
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
      ratedAcKw: summary.inverterKw ?? summary.systemKw,
      phase: config?.pricing?.connectionPhase,
    },
  };
}

export function buildProposalEquipmentSnapshot(
  pptInput: PremiumProposalPptInput,
  summary: ProposalDeckSummary,
  library: EquipmentLibrary = BUILT_IN_EQUIPMENT_LIBRARY,
  calculatedAt?: string
): EquipmentEngineeringSnapshot {
  const basis = getProposalEquipmentBasis(pptInput, summary);
  return calculateEquipmentEngineering({
    ...basis,
    module: resolveModuleProfile(library, basis.module),
    inverter: resolveInverterProfile(library, basis.inverter),
    calculatedAt,
  });
}

export function proposalEquipmentSnapshotMatchesBasis(
  snapshot: EquipmentEngineeringSnapshot,
  basis: ProposalEquipmentBasis
): boolean {
  const matchesProfile = (
    profile: { id: string; manufacturer: string; model: string },
    selected: { catalogId?: string | null; manufacturer?: string | null; model?: string | null }
  ) => {
    if (selected.catalogId) return profile.id === selected.catalogId;
    const manufacturer = equipmentManufacturerKey(selected.manufacturer);
    const modelKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return (!manufacturer || manufacturer === "unspecified" || equipmentManufacturerKey(profile.manufacturer) === manufacturer) &&
      (!selected.model || modelKey(profile.model) === modelKey(selected.model));
  };
  return (
    snapshot.engineVersion === EQUIPMENT_ENGINE_VERSION &&
    (basis.moduleCountOverride == null || snapshot.moduleCount === basis.moduleCountOverride) &&
    snapshot.module.watt === basis.module.watt &&
    Math.abs(snapshot.targetAcKw - basis.targetAcKw) < 0.001 &&
    matchesProfile(snapshot.module, basis.module) &&
    matchesProfile(snapshot.inverter, basis.inverter) &&
    (!basis.inverter.phase || snapshot.inverter.phase === basis.inverter.phase)
  );
}
