import {
  buildIndicativeInverterProfile,
  buildIndicativeModuleProfile,
  calculateEquipmentEngineering,
  calculateEquipmentRoofSpace,
  SQ_FT_PER_SQ_M,
} from "@/lib/equipment-engineering";
import { emptyMonthlyUnits } from "@/lib/bill-parse";
import { BUILT_IN_EQUIPMENT_LIBRARY, resolveInverterProfile, resolveModuleProfile, setEquipmentAvailability } from "@/lib/equipment-library";
import { parseInverterDatasheetText, parseModuleDatasheetText } from "@/lib/equipment-datasheet-parser";
import { moduleCountForPlant } from "@/lib/commercial-bom-panels";
import { explainEngineeringInHindi, minimumInverterRequirementsInHindi, recommendCompatibleInverters, recommendSameBrandModelsToCheck } from "@/lib/equipment-guidance";
import { buildProposalEquipmentSnapshot, calculateProposalEquipmentBasis, getProposalEquipmentBasis, proposalEquipmentSnapshotMatchesBasis } from "@/lib/proposal-equipment-snapshot";
import { summarizeProposalDeck } from "@/lib/proposal-ppt";
import { CURRENT_POLYCAB_GRID_TIE_MODELS, CURRENT_POLYCAB_HYBRID_MODELS } from "@/lib/equipment-catalog-inverters";
import { buildGoldenBom } from "@/lib/executive-premium-editorial/golden-quote-details";
import { defaultLineItemsFromSeed } from "@/lib/proposal-pricing-lines";
import { defaultResidentialConfig } from "@/lib/residential-requirements-schema";
import { buildVoltaicEngineering, voltaicDatasheetDetails, voltaicMonthlyGenerationUnits } from "@/components/proposals/voltaic/voltaic-live";
import { MOCK_ZENITH_DATA } from "@/components/proposals/zenith/mock-zenith-data";

export function validateEquipmentEngineeringGuards(): string[] {
  const errors: string[] = [];
  for (const watt of [540, 575, 600, 700]) {
    const design = calculateEquipmentEngineering({
      targetAcKw: 5,
      targetDcAcRatio: 1.1,
      module: buildIndicativeModuleProfile({ manufacturer: "Guard", watt }),
      inverter: buildIndicativeInverterProfile({ manufacturer: "Guard", ratedAcKw: 5 }),
      calculatedAt: "2026-01-01T00:00:00.000Z",
    });
    const expectedCount = Math.ceil(5_500 / watt);
    if (design.moduleCount !== expectedCount) {
      errors.push(`[equipment-engineering] ${watt} W count expected ${expectedCount}, got ${design.moduleCount}`);
    }
    if (design.stringSizes.reduce((sum, value) => sum + value, 0) !== design.moduleCount) {
      errors.push(`[equipment-engineering] ${watt} W string allocation does not equal module count`);
    }
    if (design.status === "invalid") {
      errors.push(`[equipment-engineering] ${watt} W baseline unexpectedly invalid: ${design.errors.join("; ")}`);
    }
  }

  const unsafe = calculateEquipmentEngineering({
    targetAcKw: 5,
    moduleCountOverride: 8,
    module: {
      ...buildIndicativeModuleProfile({ manufacturer: "Guard", watt: 700 }),
      impA: 30,
      iscA: 32,
    },
    inverter: buildIndicativeInverterProfile({ manufacturer: "Guard", ratedAcKw: 5 }),
    calculatedAt: "2026-01-01T00:00:00.000Z",
  });
  if (unsafe.status !== "invalid" || !unsafe.errors.some((message) => /current/i.test(message))) {
    errors.push("[equipment-engineering] unsafe MPPT current was not blocked");
  }

  const waaree580 = resolveModuleProfile(BUILT_IN_EQUIPMENT_LIBRARY, {
    manufacturer: "Waaree",
    model: "BiN-08-580",
    watt: 580,
  });
  const sungrow5 = resolveInverterProfile(BUILT_IN_EQUIPMENT_LIBRARY, {
    manufacturer: "Sungrow",
    model: "SG5.0RS-L",
    ratedAcKw: 5,
    phase: "single_phase",
  });
  const verified = calculateEquipmentEngineering({
    targetAcKw: 5,
    targetDcAcRatio: 1.1,
    module: waaree580,
    inverter: sungrow5,
    calculatedAt: "2026-01-01T00:00:00.000Z",
  });
  if (verified.status !== "verified" || verified.moduleCount !== 10 || verified.stringSizes.join("+") !== "10") {
    errors.push("[equipment-engineering] verified Waaree 580 W / Sungrow 5 kW design is not stable");
  }
  if (verified.requiredRoofAreaSqFt <= 0 || verified.requiredRoofAreaM2 <= 0) {
    errors.push("[equipment-engineering] shared roof-area calculation is missing");
  }
  const goldenBom = buildGoldenBom({
    customerName: "Golden guard",
    location: "",
    systemKw: 5,
    yearlyBill: 0,
    afterSolar: 0,
    saving: 0,
    paybackYears: 0,
    monthlyUnits: emptyMonthlyUnits(),
    bomOverrides: [
      { slot: 1, warranty: "Older module warranty" },
      { slot: 2, warranty: "Older inverter warranty" },
      { slot: 3, warranty: "Project-specific structure warranty" },
      { slot: 4, warranty: "Older cable warranty" },
      { slot: 5, warranty: "Older distribution board warranty" },
    ],
    residentialConfig: {
      ...defaultResidentialConfig(5),
      protectionBrands: { acdb: "Builder AC", dcdb: "Builder DC" },
    },
    pricingLineItems: defaultLineItemsFromSeed({
      hardware_inr: 0, installation_inr: 0, structure_inr: 0, subsidy_inr: 0, discount_inr: 0,
    }),
  }, verified, "en");
  if (
    !goldenBom[0]?.technical_points.some((point) => point.includes(`Voc ${waaree580.vocV} V`)) ||
    goldenBom.find((row) => row.name.startsWith("ACDB"))?.brand !== "Builder AC" ||
    goldenBom.find((row) => row.name.startsWith("DCDB"))?.brand !== "Builder DC" ||
    goldenBom.find((row) => row.name === "Protective earthing")?.quantity != null
  ) {
    errors.push("[equipment-engineering] Golden BOM lost its catalog details or substituted placeholder protection data");
  }
  const expectedGoldenWarranties = [
    ["Solar PV modules", "30 years (performance)"],
    ["String inverter", "10 years"],
    ["Module mounting structure", "Project-specific structure warranty"],
    ["AC & DC cables and connectors", "Lifetime (wiring)"],
    ["ACDB · AC protection", "5 years"],
    ["DCDB · DC protection", "5 years"],
  ];
  for (const [name, warranty] of expectedGoldenWarranties) {
    if (goldenBom.find((row) => row.name === name)?.warranty !== warranty) {
      errors.push(`[golden] ${name} BOM warranty should be ${warranty}`);
    }
  }
  const voltaic = buildVoltaicEngineering({
    ...MOCK_ZENITH_DATA,
    engineering: { ...MOCK_ZENITH_DATA.engineering, equipment: verified },
  }, null, null, "en");
  const blocked = buildVoltaicEngineering({
    ...MOCK_ZENITH_DATA,
    engineering: { ...MOCK_ZENITH_DATA.engineering, equipment: unsafe },
  }, null, null, "en");
  if (voltaic.threePhase || voltaic.acVolts !== 230 || voltaic.design.mpptCount !== 2 ||
      voltaic.design.inverterMpptMinV !== 40 || voltaic.design.inverterMpptMaxV !== 560 ||
      voltaic.design.strings[0]?.mppt !== verified.mpptAssignments[0]?.mppt ||
      voltaic.design.moduleVocTempCoeff !== waaree580.vocTempCoeffPctC) {
    errors.push("[voltaic] electrical specifications must match the selected equipment snapshot");
  }
  if (blocked.design.strings.length || blocked.design.headroomPct !== null ||
      voltaicMonthlyGenerationUnits(7200).reduce((sum, units) => sum + units, 0) !== 7200) {
    errors.push("[voltaic] invalid electrical data must stay pending and monthly yield must reconcile");
  }
  const voltaicDatasheet = voltaicDatasheetDetails(verified);
  if (!voltaic.roofSpace || voltaic.cables.length !== 6 || blocked.cables.length !== 6 ||
      blocked.cables[0]?.currentA != null || voltaic.dcRunM != null || voltaic.dcSqMm != null ||
      voltaicDatasheet.inverter?.peakEfficiencyPct !== 97.9 || voltaicDatasheet.moduleWarranty?.termEndPct !== 87.4) {
    errors.push("[voltaic] detailed legacy/quick sheets must keep roof, cable and datasheet inputs without invented lengths or allocations");
  }
  const roofSpace = calculateEquipmentRoofSpace(waaree580, 9);
  const expectedPanelArea = 1.134 * 2.278 * 9 * SQ_FT_PER_SQ_M;
  if (!roofSpace || Math.abs(roofSpace.arrayAreaSqFt - expectedPanelArea) > 0.001 ||
      Math.round(roofSpace.planningAreaSqFt) !== 300 || roofSpace.allowancePct !== 20 ||
      calculateEquipmentRoofSpace({ widthMm: 1134 }, 9) !== null) {
    errors.push("[equipment-engineering] required roof area must use exact panel dimensions and wait for missing dimensions");
  }
  const differentRatedCapacity = calculateEquipmentEngineering({
    targetAcKw: 5.2,
    moduleCountOverride: 9,
    module: waaree580,
    inverter: sungrow5,
  });
  if (differentRatedCapacity.dcAcRatio !== 1.044 ||
      differentRatedCapacity.requiredRoofAreaSqFt !== 300) {
    errors.push("[equipment-engineering] DC/AC ratio must use rated inverter output");
  }
  if (calculateEquipmentEngineering({
    targetAcKw: 5, moduleCountOverride: 34, module: waaree580, inverter: sungrow5,
  }).requiredRoofAreaSqFt !== 1134) {
    errors.push("[equipment-engineering] planning area must round once after converting to square feet");
  }
  const savedBasis = {
    targetAcKw: 5,
    targetDcAcRatio: 1.1,
    moduleCountOverride: 10,
    module: { catalogId: waaree580.id, watt: 580 },
    inverter: { catalogId: sungrow5.id, ratedAcKw: 5, phase: "single_phase" as const },
  };
  if (!proposalEquipmentSnapshotMatchesBasis(verified, savedBasis) ||
    proposalEquipmentSnapshotMatchesBasis(verified, { ...savedBasis, moduleCountOverride: 8 }) ||
    proposalEquipmentSnapshotMatchesBasis(verified, { ...savedBasis, module: { catalogId: "waaree-bin-03-700", watt: 700 } }) ||
    proposalEquipmentSnapshotMatchesBasis(verified, { ...savedBasis, targetAcKw: 6 })) {
    errors.push("[equipment-engineering] a saved Atelier design must refresh after its panel count, model or AC capacity changes");
  }

  const waaree700 = resolveModuleProfile(BUILT_IN_EQUIPMENT_LIBRARY, {
    manufacturer: "Waaree", watt: 700,
  });
  const polycab15 = resolveInverterProfile(BUILT_IN_EQUIPMENT_LIBRARY, {
    manufacturer: "Polycab", ratedAcKw: 15, phase: "three_phase",
  });
  if (waaree700.verification !== "verified" || waaree700.vocV !== 48.58 || waaree700.impA !== 17.29 ||
      polycab15.model !== "PSIT-15K-SM3" || polycab15.mpptInputs?.[0]?.maxInputCurrentA !== 15 ||
      polycab15.mpptInputs?.[1]?.strings !== 2) {
    errors.push("[equipment-engineering] official Waaree 700 W / Polycab 15 kW datasheet values are missing");
  }
  const quotedModules = moduleCountForPlant(15, 700);
  const incompatible = calculateEquipmentEngineering({
    targetAcKw: 15,
    moduleCountOverride: quotedModules,
    module: waaree700,
    inverter: polycab15,
    calculatedAt: "2026-01-01T00:00:00.000Z",
  });
  if (quotedModules !== 22 || incompatible.moduleCount !== quotedModules ||
      incompatible.status !== "invalid" || !incompatible.errors.some((message) => /MPPT 1:.*current/i.test(message))) {
    errors.push("[equipment-engineering] 22 quoted Waaree modules must be rejected against Polycab's MPPT 1 current limit");
  }
  const suggested = recommendCompatibleInverters(BUILT_IN_EQUIPMENT_LIBRARY, incompatible, "three_phase");
  const polycabHybrid = recommendCompatibleInverters(BUILT_IN_EQUIPMENT_LIBRARY, incompatible, "three_phase", "same_brand_hybrid")
    .find(({ inverter }) => inverter.model === "PHIT-15K-ETLV");
  const highRearGain = calculateEquipmentEngineering({
    targetAcKw: 15, moduleCountOverride: quotedModules, module: waaree700, inverter: polycab15,
    siteInputs: { rearCurrentGainPct: 18 },
  });
  if (!polycabHybrid || polycabHybrid.design.stringSizes.join("+") !== "11+11" ||
      polycabHybrid.inverter.mpptInputs?.length !== 4 || polycabHybrid.inverter.mpptInputs.some((input) => input.maxInputCurrentA !== 20) ||
      suggested.some(({ inverter }) => inverter.application === "hybrid") ||
      recommendCompatibleInverters(BUILT_IN_EQUIPMENT_LIBRARY, highRearGain, "three_phase", "same_brand_hybrid").length > 0) {
    errors.push("[equipment-engineering] Polycab hybrid must be shown separately only if the 22-panel layout fits site current limits");
  }
  if (polycabHybrid?.inverter.source.url) {
    const discontinued = setEquipmentAvailability(BUILT_IN_EQUIPMENT_LIBRARY, polycabHybrid.inverter.id, {
      status: "discontinued", evidenceUrl: polycabHybrid.inverter.source.url, note: "Test evidence",
    });
    const basis = {
      targetAcKw: 15, moduleCountOverride: quotedModules,
      module: { catalogId: waaree700.id, watt: waaree700.watt },
      inverter: { catalogId: polycabHybrid.inverter.id, ratedAcKw: 15, phase: polycabHybrid.inverter.phase },
    };
    const prior = calculateProposalEquipmentBasis(basis, BUILT_IN_EQUIPMENT_LIBRARY);
    const after = calculateProposalEquipmentBasis(basis, discontinued);
    if (!proposalEquipmentSnapshotMatchesBasis(prior, basis) || after.status !== "invalid" || after.stringCount !== 0 ||
        !after.discontinuedEquipment?.includes("Polycab PHIT-15K-ETLV") ||
        !discontinued.inverters.some(({ id }) => id === polycabHybrid.inverter.id) ||
        recommendCompatibleInverters(discontinued, incompatible, "three_phase", "same_brand_hybrid").length > 0) {
      errors.push("[equipment-engineering] discontinued models must be kept for history and excluded from new designs and recommendations");
    }
  }
  const solis = suggested.find(({ inverter }) => inverter.model === "S5-GR3P15K(21A)");
  if (!solis || solis.design.moduleCount !== 22 || solis.design.stringSizes.join("+") !== "11+11" ||
      !explainEngineeringInHindi(incompatible).includes("15 A")) {
    errors.push("[equipment-engineering] Hindi guidance must suggest a verified 15 kW inverter for the 22-panel case");
  }
  const voltageBlocked = calculateEquipmentEngineering({
    targetAcKw: 15,
    moduleCountOverride: quotedModules,
    module: waaree700,
    inverter: { ...polycab15, startupVoltageV: 450, maxDcVoltageV: 350 },
  });
  const shortCircuitBlocked = calculateEquipmentEngineering({
    targetAcKw: 15,
    moduleCountOverride: quotedModules,
    module: waaree700,
    inverter: {
      ...polycab15,
      mpptInputs: polycab15.mpptInputs?.map((input) => ({
        ...input, maxInputCurrentA: 30, maxInputCurrentPerStringA: 30, maxShortCircuitCurrentA: 20,
      })),
    },
  });
  const voltageExplanation = explainEngineeringInHindi(voltageBlocked);
  const currentExplanation = explainEngineeringInHindi(shortCircuitBlocked);
  const minimum = minimumInverterRequirementsInHindi(incompatible).join(" ");
  if (!voltageExplanation.includes("गर्मी") || !voltageExplanation.includes("ठंड") ||
      !currentExplanation.includes("शॉर्ट-सर्किट सीमा 20 A") ||
      !minimum.includes(`${incompatible.site?.designStringOperatingA} A`) ||
      !minimum.includes(`${incompatible.site?.designStringShortCircuitA} A`)) {
    errors.push("[equipment-engineering] guidance must distinguish hot/cold voltage limits from short-circuit current and state the panel string requirements");
  }
  if (solis) {
    const sameBrandFixture = {
      ...solis.inverter,
      id: "guard-polycab-verified-alternative",
      manufacturer: "Polycab",
    };
    const sameBrandFirst = recommendCompatibleInverters({
      ...BUILT_IN_EQUIPMENT_LIBRARY,
      inverters: [...BUILT_IN_EQUIPMENT_LIBRARY.inverters, sameBrandFixture],
    }, incompatible, "three_phase");
    if (sameBrandFirst[0]?.inverter.manufacturer !== "Polycab") {
      errors.push("[equipment-engineering] a verified compatible model of the selected brand must rank first");
    }
  }
  const sameBrandLeads = recommendSameBrandModelsToCheck(BUILT_IN_EQUIPMENT_LIBRARY, incompatible, "three_phase");
  const legacy15 = sameBrandLeads.find(({ inverter }) => inverter.id === "polycab-psit-15k-4g-legacy");
  const polycab17 = sameBrandLeads.find(({ inverter }) => inverter.model === "PSIT-17K");
  if (legacy15?.design.status !== "indicative" || legacy15.design.stringSizes.join("+") !== "11+11" ||
      !polycab17 || polycab17.design.status !== "indicative" ||
      polycab17.design.moduleCount !== 22 || polycab17.design.stringSizes.join("+") !== "11+11" ||
      sameBrandLeads.some(({ inverter }) => inverter.ratedAcKw > 17) ||
      suggested.some(({ inverter }) => inverter.ratedAcKw > 17)) {
    errors.push("[equipment-engineering] 15 kW guidance must stay within 15–17 kW and mark the legacy Polycab lead for review");
  }
  const compatible = calculateEquipmentEngineering({
    targetAcKw: 15,
    moduleCountOverride: 20,
    module: waaree700,
    inverter: polycab15,
    calculatedAt: "2026-01-01T00:00:00.000Z",
  });
  if (compatible.status !== "indicative" || compatible.stringSizes.join("+") !== "20" ||
      compatible.mpptAssignments[0]?.mppt !== 2 ||
      compatible.maxInputCurrentPerMpptA > 30 ||
      !compatible.warnings.some((warning) => /connector/i.test(warning))) {
    errors.push("[equipment-engineering] Polycab MPPT 2 requires connector-current confirmation");
  }
  const overLimit = calculateEquipmentEngineering({
    targetAcKw: 15,
    moduleCountOverride: 21,
    module: waaree700,
    inverter: polycab15,
    calculatedAt: "2026-01-01T00:00:00.000Z",
  });
  if (overLimit.status !== "invalid" || overLimit.maxModulesPerString !== 20) {
    errors.push("[equipment-engineering] 21 modules should exceed the verified Polycab string capacity");
  }

  for (const manufacturer of ["Waaree", "Vesole", "Luminous"]) {
    const profile = resolveInverterProfile(BUILT_IN_EQUIPMENT_LIBRARY, {
      manufacturer,
      ratedAcKw: 5,
      phase: "single_phase",
    });
    if (profile.manufacturer.toLowerCase() !== manufacturer.toLowerCase() || profile.verification !== "indicative") {
      errors.push(`[equipment-engineering] ${manufacturer} 5 kW design envelope is unavailable`);
    }
  }

  const polycab5 = resolveInverterProfile(BUILT_IN_EQUIPMENT_LIBRARY, { manufacturer: "Polycab", ratedAcKw: 5, phase: "single_phase" });
  if (polycab5.verification !== "verified" || polycab5.phase !== "single_phase" ||
      CURRENT_POLYCAB_GRID_TIE_MODELS.length !== 38 || CURRENT_POLYCAB_HYBRID_MODELS.length !== 9 ||
      BUILT_IN_EQUIPMENT_LIBRARY.inverters.some((entry) => entry.source.kind === "design_envelope")) {
    errors.push("[equipment-engineering] official Polycab model coverage must replace synthetic inverter options");
  }
  const polycab5ThreePhase = resolveInverterProfile(BUILT_IN_EQUIPMENT_LIBRARY, { manufacturer: "Polycab", ratedAcKw: 5, phase: "three_phase" });
  const polycab55SinglePhase = CURRENT_POLYCAB_GRID_TIE_MODELS.find((entry) => entry.ratedAcKw === 5.5 && entry.phase === "single_phase");
  const invalidSinglePhase = polycab55SinglePhase && calculateEquipmentEngineering({
    targetAcKw: 5.5, moduleCountOverride: 9, module: waaree580, inverter: polycab55SinglePhase,
  });
  if (polycab5ThreePhase.phase !== "three_phase" || polycab5ThreePhase.verification !== "verified" ||
      invalidSinglePhase?.status !== "invalid" || invalidSinglePhase.mpptAssignments.length ||
      [5.01, 5.5, 6, 8, 10].some((ratedAcKw) =>
        resolveInverterProfile(BUILT_IN_EQUIPMENT_LIBRARY, { manufacturer: "Polycab", ratedAcKw, phase: "single_phase" }).phase !== "three_phase"
      )) {
    errors.push("[equipment-engineering] 5 kW must support either inverter phase while every rating above 5 kW requires three-phase");
  }
  const quote10 = {
    customerName: "10 kW three-phase guard", location: "Satna", systemKw: 10,
    yearlyBill: 0, afterSolar: 0, saving: 0, paybackYears: 0, monthlyUnits: emptyMonthlyUnits(),
    residentialConfig: {
      ...defaultResidentialConfig(10),
      solar: { ...defaultResidentialConfig(10).solar, watt: 700, brand: "Waaree" },
      inverterBrandOptions: [{ brand: "Polycab" }],
      equipmentSelection: { moduleCatalogId: waaree700.id, inverterCatalogId: polycab5.id, inverterModel: polycab5.model },
      pricing: { connectionPhase: "single_phase" as const },
    },
  };
  const quoteSummary = summarizeProposalDeck(quote10);
  const fiveKw = defaultResidentialConfig(5).solar;
  const chosenPhase = (phase: "single_phase" | "three_phase") => {
    const input = {
      ...quote10,
      systemKw: 5,
      residentialConfig: { ...quote10.residentialConfig,
        solar: { ...fiveKw, watt: 580, brand: "Waaree" },
        equipmentSelection: { inverterPhase: phase },
      },
    };
    return buildProposalEquipmentSnapshot(input, summarizeProposalDeck(input));
  };
  const chosenSinglePhase = chosenPhase("single_phase");
  const chosenThreePhase = chosenPhase("three_phase");
  if (chosenSinglePhase.inverter.phase !== "single_phase" || chosenThreePhase.inverter.phase !== "three_phase" ||
      chosenSinglePhase.connectionPhaseUpgradeRequired || !chosenThreePhase.connectionPhaseUpgradeRequired) {
    errors.push("[equipment-engineering] explicit 5 kW inverter phase must stay separate from the customer's service phase");
  }
  const autoTen = buildProposalEquipmentSnapshot(quote10, quoteSummary);
  const exactSm2 = buildProposalEquipmentSnapshot({
    ...quote10,
    residentialConfig: { ...quote10.residentialConfig, equipmentSelection: {
      moduleCatalogId: waaree700.id, inverterCatalogId: "polycab-psit-10k-sm2", inverterModel: "PSIT-10K-SM2",
    } },
  }, quoteSummary);
  const perMpptCapped = calculateEquipmentEngineering({
    targetAcKw: 10, moduleCountOverride: 18, module: waaree580,
    inverter: {
      ...exactSm2.inverter,
      mpptInputs: exactSm2.inverter.mpptInputs?.map((input) => ({ ...input, maxPvPowerKw: 5 })),
    },
  });
  if (autoTen.inverter.phase !== "three_phase" || autoTen.inverter.model !== "PSIT-10K-SM1R2" ||
      !autoTen.connectionPhaseUpgradeRequired || autoTen.stringSizes.join("+") !== "15" ||
      exactSm2.status !== "invalid" || exactSm2.mpptAssignments.length || perMpptCapped.status !== "invalid" ||
      proposalEquipmentSnapshotMatchesBasis({
        ...autoTen, inverter: { ...autoTen.inverter, phase: "single_phase" },
      }, getProposalEquipmentBasis(quote10, quoteSummary))) {
    errors.push("[equipment-engineering] 10 kW must use three-phase and check exact model voltage, current and per-MPPT PV limits");
  }
  const withSurvey = {
    ...quote10,
    residentialConfig: {
      ...quote10.residentialConfig,
      siteEngineering: { minCellTempC: -10, maxCellTempC: 85, rearCurrentGainPct: 0, usableRoofAreaSqFt: 450 },
    },
  };
  const surveyedDesign = buildProposalEquipmentSnapshot(withSurvey, quoteSummary);
  const higherGain = buildProposalEquipmentSnapshot({
    ...withSurvey,
    residentialConfig: {
      ...withSurvey.residentialConfig,
      siteEngineering: { ...withSurvey.residentialConfig.siteEngineering, rearCurrentGainPct: 18 },
    },
  }, quoteSummary);
  if (surveyedDesign.site?.temperaturesFromSite !== true || surveyedDesign.site.roofAreaCheck !== "below_estimate" ||
      surveyedDesign.moduleVocColdV <= autoTen.moduleVocColdV || surveyedDesign.moduleVmpHotV >= autoTen.moduleVmpHotV ||
      surveyedDesign.site.designStringShortCircuitA <= waaree700.iscA * 1.25 ||
      higherGain.status !== "invalid" || higherGain.mpptAssignments.length ||
      !higherGain.errors.some((message) => message.includes("20.4 A")) ||
      proposalEquipmentSnapshotMatchesBasis(autoTen, getProposalEquipmentBasis(withSurvey, quoteSummary))) {
    errors.push("[equipment-engineering] site temperature, rear current and roof survey must drive the shared quote calculation");
  }

  for (const manufacturer of ["Vikram Solar", "RenewSys", "LONGi", "Jinko Solar"]) {
    const profile = resolveModuleProfile(BUILT_IN_EQUIPMENT_LIBRARY, {
      manufacturer,
      watt: 580,
    });
    if (profile.manufacturer !== manufacturer || profile.verification !== "indicative") {
      errors.push(`[equipment-engineering] ${manufacturer} 580 W design envelope is unavailable`);
    }
  }

  const moduleExtraction = parseModuleDatasheetText(
    "BiN-08-580 Open circuit voltage Voc 52.60 V Maximum power voltage Vmp 44.10 V Short circuit current Isc 14.00 A Maximum power current Imp 13.20 A Maximum system voltage 1500 V Dimensions 2278 x 1134 mm",
    waaree580
  );
  if (moduleExtraction.patch.vocV !== 52.6 || moduleExtraction.patch.widthMm !== 1134) {
    errors.push("[equipment-engineering] module datasheet extraction failed");
  }

  const inverterExtraction = parseInverterDatasheetText(
    "SG5.0RS-L Max. PV input voltage 600 V Min. operating PV voltage / Start-up input voltage 40 V / 50 V MPP voltage range 40 V - 560 V No. of independent MPP inputs 2 No. of PV strings per MPPT 1 Max. PV input current 16 A Max. DC short-circuit current 20 A",
    sungrow5
  );
  if (inverterExtraction.patch.mpptMaxV !== 560 || inverterExtraction.patch.startupVoltageV !== 50) {
    errors.push("[equipment-engineering] inverter datasheet extraction failed");
  }
  const aggregateCurrent = parseInverterDatasheetText(
    "SG5.0RS-L Max. PV input current 32 A (16 A /16 A) Max. DC short-circuit current 40 A (20 A /20 A)",
    sungrow5
  );
  if (aggregateCurrent.patch.maxInputCurrentPerMpptA != null || aggregateCurrent.patch.maxShortCircuitCurrentPerMpptA != null) {
    errors.push("[equipment-engineering] aggregate OEM currents must not be interpreted as per-MPPT ratings");
  }
  return errors;
}
