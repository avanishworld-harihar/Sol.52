import { calculateEquipmentEngineering, getInverterMpptInputs, proposalInverterPhase, type EquipmentEngineeringSnapshot, type InverterProfile } from "@/lib/equipment-engineering";
import { equipmentManufacturerKey, isEquipmentDiscontinued, type EquipmentLibrary } from "@/lib/equipment-library";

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
  connectionPhase?: "single_phase" | "three_phase",
  alternatives?: "same_brand_hybrid"
): InverterRecommendation[] {
  if (current.module.verification !== "verified") return [];
  const phase = connectionPhase ?? current.inverter.phase;
  return library.inverters
    .filter((inverter) =>
      inverter.id !== current.inverter.id &&
      !isEquipmentDiscontinued(library, inverter.id) &&
      library.availability?.[inverter.id]?.status !== "availability_pending" &&
      inverter.verification === "verified" &&
      (inverter.source.kind === "manufacturer_datasheet" || inverter.source.kind === "manufacturer_page") &&
      (inverter.gridConnectionVoltageV ?? 0) <= 500 &&
      (alternatives === "same_brand_hybrid"
        ? inverter.application === "hybrid" && sameManufacturer(inverter.manufacturer, current.inverter.manufacturer)
        : inverter.application !== "hybrid" || current.inverter.application === "hybrid") &&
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
      !isEquipmentDiscontinued(library, inverter.id) &&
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
  if (design.discontinuedEquipment?.length) {
    return `${design.discontinuedEquipment.join(", ")} का मॉडल बंद हो चुका है। नया प्रस्ताव बनाने के लिए दूसरा मॉडल चुनें।`;
  }
  const { inverter, moduleCount, minModulesPerString, maxModulesPerString, actualDcKw, site } = design;
  const reasons: string[] = [];
  if (proposalInverterPhase(inverter.ratedAcKw) === "three_phase" && inverter.phase !== "three_phase") {
    reasons.push("फेज़ की समस्या। इस क्षमता के प्रस्ताव के लिए तीन-फेज़ इन्वर्टर चाहिए।");
  }
  if (inverter.maxPvPowerKw != null && actualDcKw > inverter.maxPvPowerKw) {
    reasons.push(`पैनलों की क्षमता ज़्यादा है। कुल ${actualDcKw} kWp के पैनल हैं। यह इन्वर्टर ${inverter.maxPvPowerKw} kWp तक ले सकता है।`);
  }
  if (design.dcAcRatio > (inverter.maxDcAcRatio ?? 1.3)) {
    reasons.push("पैनलों की कुल क्षमता इस इन्वर्टर की अनुमत DC/AC सीमा से ज़्यादा है।");
  }
  if (minModulesPerString > maxModulesPerString) {
    reasons.push(`तापमान और वोल्टेज की समस्या। गर्मी में चलने के लिए एक स्ट्रिंग में कम से कम ${minModulesPerString} पैनल चाहिए। ठंड में वोल्टेज सीमा के अंदर अधिकतम ${maxModulesPerString} पैनल रख सकते हैं। ऐसी वोल्टेज रेंज वाला इन्वर्टर देखें जिसमें दोनों शर्तें पूरी हों।`);
  } else if (moduleCount < minModulesPerString) {
    reasons.push(`गर्मी में वोल्टेज कम पड़ेगा। एक स्ट्रिंग के लिए कम से कम ${minModulesPerString} पैनल चाहिए और आपके पास ${moduleCount} हैं। कम वोल्टेज पर शुरू और काम करने वाला इन्वर्टर देखें।`);
  } else if (design.maxParallelStringsPerMppt === 0) {
    const currentLimits = site ? getInverterMpptInputs(inverter).flatMap((input, index) => {
      const operatingLimit = Math.min(input.maxInputCurrentA, input.maxInputCurrentPerStringA ?? Infinity);
      const limits: string[] = [];
      if (site.designStringOperatingA > operatingLimit) {
        limits.push(`चलने की सीमा ${operatingLimit} A है और एक स्ट्रिंग के लिए ${site.designStringOperatingA} A चाहिए।`);
      }
      if (site.designStringShortCircuitA > input.maxShortCircuitCurrentA) {
        limits.push(`शॉर्ट-सर्किट सीमा ${input.maxShortCircuitCurrentA} A है और सुरक्षा की गणना के लिए ${site.designStringShortCircuitA} A चाहिए।`);
      }
      if (limits.length === 0 && input.strings > 1 && 2 * site.designStringOperatingA > input.maxInputCurrentA) {
        limits.push(`दो स्ट्रिंग लगाने पर उनका कुल करंट ${Number((2 * site.designStringOperatingA).toFixed(2))} A होगा। इस इनपुट की कुल सीमा ${input.maxInputCurrentA} A है।`);
      } else if (limits.length === 0 && input.strings > 1 && 2 * site.designStringShortCircuitA > input.maxShortCircuitCurrentA) {
        limits.push(`दो स्ट्रिंग का सुरक्षा वाला करंट ${Number((2 * site.designStringShortCircuitA).toFixed(2))} A होगा। इसकी शॉर्ट-सर्किट सीमा ${input.maxShortCircuitCurrentA} A है।`);
      }
      return limits.length ? [`इनपुट ${index + 1} पर ${limits.join(" ")}`] : [];
    }) : [];
    if (currentLimits.length) reasons.push(`करंट (एम्पियर) की समस्या। ${currentLimits.slice(0, 2).join(" ")}`);
    reasons.push(`इस इन्वर्टर के उपलब्ध इनपुट पर सभी ${moduleCount} पैनलों का जोड़ नहीं बन रहा। वोल्टेज के हिसाब से हर स्ट्रिंग में ${minModulesPerString} से ${maxModulesPerString} पैनल आ सकते हैं। ऐसा इन्वर्टर देखें जिसके इनपुट पूरे पैनल संभाल सकें।`);
  }
  return reasons.join(" ") || "इस पैनल और इन्वर्टर का जोड़ पास नहीं हुआ। नीचे तकनीकी विवरण देखें।";
}

export function minimumInverterRequirementsInHindi(design: EquipmentEngineeringSnapshot): string[] {
  const { targetAcKw, actualDcKw, inverter, site } = design;
  const phase = proposalInverterPhase(targetAcKw, inverter.phase) === "three_phase" ? "तीन-फेज़" : "सिंगल-फेज़";
  return [
    `${targetAcKw} kW AC के लक्ष्य के लिए ${phase} मॉडल देखें। उसके DC इनपुट में ${actualDcKw} kWp के पैनलों की अनुमति होनी चाहिए।`,
    ...(site && design.module.verification === "verified" ? [
      `एक स्ट्रिंग वाले इनपुट पर कम से कम ${site.designStringOperatingA} A ऑपरेटिंग करंट और ${site.designStringShortCircuitA} A शॉर्ट-सर्किट करंट की अनुमति चाहिए। एक इनपुट पर दो स्ट्रिंग हों तो दोनों का करंट जुड़ता है।`,
    ] : []),
    "गर्मी में स्ट्रिंग का वोल्टेज इन्वर्टर की न्यूनतम सीमा से ऊपर और ठंड में उसकी अधिकतम सीमा के अंदर होना चाहिए। सटीक सीमा पैनलों की संख्या और साइट के तापमान पर निर्भर है।",
  ];
}
