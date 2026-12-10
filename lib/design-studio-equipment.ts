import { proposalInverterPhase } from "@/lib/equipment-engineering";
import { isEquipmentDiscontinued, type EquipmentLibrary } from "@/lib/equipment-library";
import type { PanelSpec } from "@/lib/panel-layout";
import { calculateProposalEquipmentBasis } from "@/lib/proposal-equipment-snapshot";
import type { SiteEngineeringInputs } from "@/lib/equipment-engineering";

export function calculateStudioEquipment(
  library: EquipmentLibrary,
  panel: PanelSpec,
  panelCount: number,
  inverterId: string | null | undefined,
  siteInputs?: SiteEngineeringInputs
) {
  if (!panelCount || !inverterId) return null;
  const moduleProfile = library.modules.find((entry) =>
    entry.id === panel.catalog_id && entry.watt === panel.wattage &&
    entry.widthMm === panel.width_mm && entry.heightMm === panel.height_mm
  );
  const inverter = library.inverters.find((entry) => entry.id === inverterId);
  if (!moduleProfile || !inverter || isEquipmentDiscontinued(library, inverter.id) ||
    inverter.phase !== proposalInverterPhase(inverter.ratedAcKw, inverter.phase)) return null;

  return calculateProposalEquipmentBasis({
    targetAcKw: inverter.ratedAcKw,
    moduleCountOverride: panelCount,
    siteInputs,
    module: { catalogId: moduleProfile.id, manufacturer: moduleProfile.manufacturer, watt: moduleProfile.watt },
    inverter: {
      catalogId: inverter.id,
      manufacturer: inverter.manufacturer,
      ratedAcKw: inverter.ratedAcKw,
      phase: inverter.phase,
    },
  }, library);
}
