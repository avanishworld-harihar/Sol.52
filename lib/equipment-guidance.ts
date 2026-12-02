import { calculateEquipmentEngineering, type EquipmentEngineeringSnapshot, type InverterProfile } from "@/lib/equipment-engineering";
import { equipmentManufacturerKey, type EquipmentLibrary } from "@/lib/equipment-library";

export type InverterRecommendation = {
  inverter: InverterProfile;
  design: EquipmentEngineeringSnapshot;
};

function sameManufacturer(a: string, b: string): boolean {
  return equipmentManufacturerKey(a) === equipmentManufacturerKey(b);
}

function candidateDesign(current: EquipmentEngineeringSnapshot, inverter: InverterProfile): InverterRecommendation {
  return {
    inverter,
    design: calculateEquipmentEngineering({
      targetAcKw: inverter.ratedAcKw,
      moduleCountOverride: current.moduleCount,
      module: current.module,
      inverter,
      siteInputs: current.site?.inputs,
      calculatedAt: current.calculatedAt,
    }),
  };
}

function nearbyRating(current: EquipmentEngineeringSnapshot, inverter: InverterProfile): boolean {
  const largestNearbyRating = current.targetAcKw + Math.min(2, current.targetAcKw * 0.15);
  return inverter.ratedAcKw >= current.targetAcKw &&
    inverter.ratedAcKw <= largestNearbyRating + 0.001;
}

/** Only offer exact, datasheet-backed models that pass the same check as proposal creation. */
export function recommendCompatibleInverters(
  library: EquipmentLibrary,
  current: EquipmentEngineeringSnapshot,
  connectionPhase?: "single_phase" | "three_phase"
): InverterRecommendation[] {
  if (current.module.verification !== "verified") return [];
  const phase = connectionPhase ?? current.inverter.phase;
  return library.inverters
    .filter((inverter) =>
      inverter.id !== current.inverter.id &&
      inverter.verification === "verified" &&
      (inverter.source.kind === "manufacturer_datasheet" || inverter.source.kind === "manufacturer_page") &&
      (inverter.gridConnectionVoltageV ?? 0) <= 500 &&
      (inverter.application !== "hybrid" || current.inverter.application === "hybrid") &&
      inverter.phase === phase &&
      nearbyRating(current, inverter)
    )
    .map((inverter) => candidateDesign(current, inverter))
    .filter(({ design }) => design.status === "verified")
    .sort((a, b) => {
      const sameBrandDifference = Number(sameManufacturer(b.inverter.manufacturer, current.inverter.manufacturer)) -
        Number(sameManufacturer(a.inverter.manufacturer, current.inverter.manufacturer));
      if (sameBrandDifference) return sameBrandDifference;
      const ratingDifference = Math.abs(a.inverter.ratedAcKw - current.targetAcKw) -
        Math.abs(b.inverter.ratedAcKw - current.targetAcKw);
      const polycabPriority = Number(sameManufacturer(b.inverter.manufacturer, "Polycab")) -
        Number(sameManufacturer(a.inverter.manufacturer, "Polycab"));
      return ratingDifference || polycabPriority || a.inverter.manufacturer.localeCompare(b.inverter.manufacturer);
    })
    .slice(0, 4);
}

/** Datasheet-backed same-brand leads with missing electrical verification stay amber. */
export function recommendSameBrandModelsToCheck(
  library: EquipmentLibrary,
  current: EquipmentEngineeringSnapshot,
  connectionPhase?: "single_phase" | "three_phase"
): InverterRecommendation[] {
  if (current.module.verification !== "verified") return [];
  const phase = connectionPhase ?? current.inverter.phase;
  return library.inverters
    .filter((inverter) =>
      inverter.id !== current.inverter.id &&
      sameManufacturer(inverter.manufacturer, current.inverter.manufacturer) &&
      inverter.verification !== "verified" &&
      (inverter.source.kind === "manufacturer_datasheet" || inverter.source.kind === "manufacturer_page") &&
      (inverter.gridConnectionVoltageV ?? 0) <= 500 &&
      (inverter.application !== "hybrid" || current.inverter.application === "hybrid") &&
      inverter.phase === phase && nearbyRating(current, inverter)
    )
    .map((inverter) => candidateDesign(current, inverter))
    .filter(({ design }) => design.status === "indicative")
    .sort((a, b) => Math.abs(a.inverter.ratedAcKw - current.targetAcKw) -
      Math.abs(b.inverter.ratedAcKw - current.targetAcKw))
    .slice(0, 2);
}

/** A short user-facing explanation; detailed numeric errors remain visible below it. */
export function explainEngineeringInHindi(design: EquipmentEngineeringSnapshot): string {
  if (design.status !== "invalid") return "";
  const { module, inverter, moduleCount } = design;
  const operatingCurrent = design.site?.designStringOperatingA ?? module.impA;
  const label = `${moduleCount} × ${module.watt} W पैनल`;
  const inputs = inverter.mpptInputs ?? Array.from({ length: inverter.mpptCount }, () => ({
    strings: inverter.stringsPerMppt,
    maxInputCurrentA: inverter.maxInputCurrentPerMpptA,
    maxShortCircuitCurrentA: inverter.maxShortCircuitCurrentPerMpptA,
  }));
  const currentLimited = inputs.map((input, index) => ({
    index,
    limit: Math.min(
      input.maxInputCurrentA,
      "maxInputCurrentPerStringA" in input && typeof input.maxInputCurrentPerStringA === "number"
        ? input.maxInputCurrentPerStringA : Number.POSITIVE_INFINITY
    ),
  })).find(({ limit }) => operatingCurrent > limit);
  if (design.stringCount === 0 && currentLimited) {
    const { index, limit } = currentLimited;
    return `${label} को ${inverter.manufacturer} ${inverter.model} से जोड़ने की सुरक्षित string योजना नहीं बन रही। ` +
      `इसके MPPT ${index + 1} की करंट सीमा ${limit} A है, जबकि स्ट्रिंग का डिज़ाइन ऑपरेटिंग करंट ${operatingCurrent} A है। ` +
      `बाकी उपलब्ध inputs भी सभी ${moduleCount} पैनल नहीं संभाल पा रहे। नीचे जाँचा हुआ विकल्प चुनें।`;
  }
  if (design.stringCount === 0) {
    return `${label} इस inverter की voltage, current या string-input सीमा में नहीं आ रहे। ` +
      `नीचे जाँचा हुआ inverter चुनें, या panel/inverter model बदलकर फिर जाँचें।`;
  }
  return `${label} और ${inverter.manufacturer} ${inverter.model} का यह संयोजन तकनीकी सीमा पार कर रहा है। ` +
    `नीचे कारण देखें और जाँचा हुआ विकल्प चुनें।`;
}
