import { calculateEquipmentEngineering, type EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";
import {
  BUILT_IN_EQUIPMENT_LIBRARY,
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
  return (
    (basis.moduleCountOverride == null || snapshot.moduleCount === basis.moduleCountOverride) &&
    snapshot.module.watt === basis.module.watt &&
    Math.abs(snapshot.targetAcKw - basis.targetAcKw) < 0.001 &&
    (!basis.module.catalogId || snapshot.module.id === basis.module.catalogId) &&
    (!basis.inverter.catalogId || snapshot.inverter.id === basis.inverter.catalogId) &&
    (!basis.inverter.phase || snapshot.inverter.phase === basis.inverter.phase)
  );
}
