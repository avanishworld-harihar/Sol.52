import { z } from "zod";

export const EQUIPMENT_ENGINE_VERSION = "1.4.0";

export const SQ_FT_PER_SQ_M = 10.7639;
export const DEFAULT_ROOF_CLEARANCE_FACTOR = 1.2;
export const DEFAULT_DESIGN_CELL_TEMPERATURES = { minC: 2, maxC: 70 } as const;
const SHORT_CIRCUIT_DESIGN_FACTOR = 1.25;

export const siteEngineeringInputsSchema = z.object({
  minCellTempC: z.number().min(-80).max(25).optional(),
  maxCellTempC: z.number().min(26).max(125).optional(),
  rearCurrentGainPct: z.number().min(0).max(100).optional(),
  usableRoofAreaSqFt: z.number().positive().max(10_000_000).optional(),
});

export type SiteEngineeringInputs = z.infer<typeof siteEngineeringInputsSchema>;

const sourceMetaSchema = z.object({
  url: z.string().url().optional(),
  kind: z.enum(["manufacturer_page", "manufacturer_datasheet", "manual_verified", "design_envelope"]),
  checkedAt: z.string().optional(),
  contentHash: z.string().optional(),
});

export const pvModuleProfileSchema = z.object({
  id: z.string().min(1).max(120),
  manufacturer: z.string().min(1).max(120),
  model: z.string().min(1).max(160),
  watt: z.number().min(50).max(2_000),
  technology: z.string().max(120).optional(),
  vocV: z.number().positive().max(200),
  vmpV: z.number().positive().max(200),
  iscA: z.number().positive().max(100),
  impA: z.number().positive().max(100),
  vocTempCoeffPctC: z.number().min(-2).max(0),
  iscTempCoeffPctC: z.number().min(-2).max(2).optional(),
  pmaxTempCoeffPctC: z.number().min(-2).max(0).optional(),
  vmpTempCoeffPctC: z.number().min(-2).max(0).optional(),
  maxSystemVoltageV: z.number().positive().max(2_000),
  efficiencyPct: z.number().positive().max(40).optional(),
  performanceWarranty: z.object({
    firstYearPct: z.number().min(0).max(100),
    termYears: z.number().int().positive(),
    termEndPct: z.number().min(0).max(100),
  }).optional(),
  widthMm: z.number().int().min(100).max(5_000).optional(),
  heightMm: z.number().int().min(100).max(5_000).optional(),
  cells: z.string().max(80).optional(),
  verification: z.enum(["verified", "indicative", "review_required"]),
  revision: z.number().int().min(1).default(1),
  source: sourceMetaSchema,
});

export const inverterProfileSchema = z.object({
  id: z.string().min(1).max(120),
  manufacturer: z.string().min(1).max(120),
  model: z.string().min(1).max(160),
  ratedAcKw: z.number().positive().max(20_000),
  phase: z.enum(["single_phase", "three_phase"]),
  application: z.enum(["grid_tie", "hybrid"]).optional(),
  gridConnectionVoltageV: z.number().positive().max(2_000).optional(),
  maxPvPowerKw: z.number().positive().max(30_000).optional(),
  maxDcVoltageV: z.number().positive().max(2_000),
  startupVoltageV: z.number().positive().max(2_000),
  mpptMinV: z.number().positive().max(2_000),
  mpptMaxV: z.number().positive().max(2_000),
  fullPowerMpptMinV: z.number().positive().max(2_000).optional(),
  fullPowerMpptMaxV: z.number().positive().max(2_000).optional(),
  mpptCount: z.number().int().min(1).max(100),
  stringsPerMppt: z.number().int().min(1).max(20),
  maxInputCurrentPerMpptA: z.number().positive().max(1_000),
  maxShortCircuitCurrentPerMpptA: z.number().positive().max(2_000),
  mpptInputs: z.array(z.object({
    strings: z.number().int().min(1).max(20),
    maxInputCurrentA: z.number().positive().max(1_000),
    maxShortCircuitCurrentA: z.number().positive().max(2_000),
    maxInputCurrentPerStringA: z.number().positive().max(1_000).optional(),
    maxPvPowerKw: z.number().positive().max(30_000).optional(),
  })).min(1).max(100).optional(),
  maxDcAcRatio: z.number().min(1).max(3).optional(),
  datasheetDetails: z.object({
    peakEfficiencyPct: z.number().positive().max(100).optional(),
    ingressProtection: z.string().max(30).optional(),
    antiIslandingStandard: z.string().max(60).optional(),
    monitoring: z.string().max(120).optional(),
  }).optional(),
  verification: z.enum(["verified", "indicative", "review_required"]),
  revision: z.number().int().min(1).default(1),
  source: sourceMetaSchema,
}).superRefine((profile, context) => {
  if (profile.mpptInputs && profile.mpptInputs.length !== profile.mpptCount) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["mpptInputs"],
      message: "Provide one input-limit entry for each MPPT.",
    });
  }
});

export type PvModuleProfile = z.infer<typeof pvModuleProfileSchema>;
export type InverterProfile = z.infer<typeof inverterProfileSchema>;

/** Default phase policy for the app's India grid-tie proposals, independent of the customer's existing meter. */
export function proposalInverterPhase(ratedAcKw: number, preferredPhase?: InverterProfile["phase"]) {
  return ratedAcKw > 5 ? "three_phase" as const : preferredPhase;
}

export type EquipmentEngineeringSnapshot = {
  engineVersion: string;
  calculatedAt: string;
  proposalBasisKey?: string;
  connectionPhaseUpgradeRequired?: boolean;
  discontinuedEquipment?: string[];
  status: "verified" | "indicative" | "invalid";
  module: PvModuleProfile;
  inverter: InverterProfile;
  targetAcKw: number;
  targetDcKw: number;
  actualDcKw: number;
  dcAcRatio: number;
  moduleCount: number;
  minModulesPerString: number;
  maxModulesPerString: number;
  stringCount: number;
  stringSizes: number[];
  mpptAllocation: number[][];
  mpptAssignments: { mppt: number; stringSizes: number[] }[];
  designCellTemperatures?: { minC: number; maxC: number };
  site?: {
    inputs: SiteEngineeringInputs;
    temperaturesFromSite: boolean;
    rearCurrentConfirmationPending: boolean;
    designStringOperatingA: number;
    designStringShortCircuitA: number;
    roofAreaCheck: "pending" | "fits_estimate" | "below_estimate";
  };
  moduleVocColdV: number;
  moduleVmpColdV: number;
  moduleVmpHotV: number;
  maxStringVocColdV: number;
  minStringVmpHotV: number;
  maxParallelStringsPerMppt: number;
  maxInputCurrentPerMpptA: number;
  maxShortCircuitCurrentPerMpptA: number;
  moduleAreaM2: number;
  roofClearanceFactor: number;
  requiredRoofAreaM2: number;
  requiredRoofAreaSqFt: number;
  warnings: string[];
  errors: string[];
};

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function calculateEquipmentRoofSpace(
  module: Pick<PvModuleProfile, "widthMm" | "heightMm">,
  moduleCount: number,
  clearanceFactor = DEFAULT_ROOF_CLEARANCE_FACTOR
) {
  const { widthMm, heightMm } = module;
  if (!widthMm || !heightMm || widthMm <= 0 || heightMm <= 0 || !Number.isSafeInteger(moduleCount) || moduleCount <= 0) {
    return null;
  }

  const moduleAreaM2 = (widthMm * heightMm) / 1_000_000;
  const arrayAreaSqFt = moduleAreaM2 * moduleCount * SQ_FT_PER_SQ_M;
  const planningAreaM2 = moduleAreaM2 * moduleCount * clearanceFactor;
  return {
    widthMm,
    heightMm,
    moduleAreaM2,
    arrayAreaSqFt,
    planningAreaM2,
    planningAreaSqFt: planningAreaM2 * SQ_FT_PER_SQ_M,
    allowancePct: Math.round((clearanceFactor - 1) * 100),
  };
}

type MpptInput = NonNullable<InverterProfile["mpptInputs"]>[number];

export function getInverterMpptInputs(inverter: InverterProfile): MpptInput[] {
  return inverter.mpptInputs ?? Array.from({ length: inverter.mpptCount }, () => ({
    strings: inverter.stringsPerMppt,
    maxInputCurrentA: inverter.maxInputCurrentPerMpptA,
    maxShortCircuitCurrentA: inverter.maxShortCircuitCurrentPerMpptA,
  }));
}

function planScore(plan: number[][]): number {
  const sizes = plan.flat();
  if (sizes.length === 0) return 0;
  return (Math.max(...sizes) - Math.min(...sizes)) * 100 + sizes.length;
}

function allocateMppts(
  moduleCount: number,
  minModulesPerString: number,
  maxModulesPerString: number,
  inputs: MpptInput[],
  moduleImpA: number,
  designIscA: number,
  moduleWatt: number
): { allocation: number[][]; usableStrings: number[] } {
  const usableStrings = inputs.map((input) => Math.min(
    input.strings,
    Math.floor(input.maxInputCurrentA / moduleImpA),
    Math.floor(input.maxShortCircuitCurrentA / designIscA),
    input.maxInputCurrentPerStringA != null && moduleImpA > input.maxInputCurrentPerStringA ? 0 : input.strings
  ));
  if (moduleCount > maxModulesPerString * usableStrings.reduce((sum, count) => sum + count, 0)) {
    return { allocation: [], usableStrings };
  }
  // Parallel strings on one MPPT must have the same module count. This bounded
  // search also respects each MPPT's own connector and current limits.
  let plans = new Map<number, number[][]>([[0, []]]);
  for (let index = 0; index < inputs.length; index += 1) {
    const next = new Map<number, number[][]>();
    for (const [used, plan] of plans) {
      if (!next.has(used)) next.set(used, [...plan, []]);
      for (let parallel = 1; parallel <= usableStrings[index]; parallel += 1) {
        const inputPower = inputs[index].maxPvPowerKw;
        const maxSize = inputPower == null
          ? maxModulesPerString
          : Math.min(maxModulesPerString, Math.floor(inputPower * 1_000 / (parallel * moduleWatt)));
        for (let size = maxSize; size >= minModulesPerString; size -= 1) {
          const total = used + parallel * size;
          if (total > moduleCount) continue;
          const candidate = [...plan, Array(parallel).fill(size)];
          const previous = next.get(total);
          if (!previous || planScore(candidate) < planScore(previous)) next.set(total, candidate);
        }
      }
    }
    plans = next;
  }
  return { allocation: plans.get(moduleCount) ?? [], usableStrings };
}

/**
 * One deterministic electrical sizing engine for every proposal preset.
 * A result is only `verified` when both selected equipment profiles come from
 * validated manufacturer data; design-envelope fallbacks remain visibly indicative.
 */
export function calculateEquipmentEngineering(input: {
  targetAcKw: number;
  targetDcAcRatio?: number;
  moduleCountOverride?: number | null;
  module: PvModuleProfile;
  inverter: InverterProfile;
  minCellTempC?: number;
  maxCellTempC?: number;
  siteInputs?: SiteEngineeringInputs;
  calculatedAt?: string;
}): EquipmentEngineeringSnapshot {
  const moduleProfile = pvModuleProfileSchema.parse(input.module);
  const inverter = inverterProfileSchema.parse(input.inverter);
  const targetAcKw = Math.max(0.1, input.targetAcKw);
  const requestedRatio = Math.max(1, input.targetDcAcRatio ?? 1.1);
  const allowedRatio = inverter.maxDcAcRatio ?? 1.3;
  const targetDcAcRatio = Math.min(requestedRatio, allowedRatio);
  const targetDcKw = round(targetAcKw * targetDcAcRatio, 3);
  const moduleCount = Math.max(
    1,
    Math.round(input.moduleCountOverride ?? Math.ceil((targetDcKw * 1_000) / moduleProfile.watt))
  );
  const actualDcKw = round((moduleCount * moduleProfile.watt) / 1_000, 3);
  const dcAcRatio = round(actualDcKw / inverter.ratedAcKw, 3);
  const siteInputs = siteEngineeringInputsSchema.parse(input.siteInputs ?? {});
  const minCellTempC = siteInputs.minCellTempC ?? input.minCellTempC ?? DEFAULT_DESIGN_CELL_TEMPERATURES.minC;
  const maxCellTempC = siteInputs.maxCellTempC ?? input.maxCellTempC ?? DEFAULT_DESIGN_CELL_TEMPERATURES.maxC;
  const temperaturesFromSite = (siteInputs.minCellTempC ?? input.minCellTempC) != null &&
    (siteInputs.maxCellTempC ?? input.maxCellTempC) != null;
  const rearCurrentConfirmationPending = /bifacial/i.test(moduleProfile.technology ?? "") && siteInputs.rearCurrentGainPct == null;

  const moduleVocColdV =
    moduleProfile.vocV *
      (1 + (moduleProfile.vocTempCoeffPctC / 100) * (minCellTempC - 25));
  const vmpCoeff = moduleProfile.pmaxTempCoeffPctC ?? moduleProfile.vocTempCoeffPctC;
  const vmpTemperatureCoeff = moduleProfile.vmpTempCoeffPctC ?? vmpCoeff;
  const moduleVmpColdV = moduleProfile.vmpV * (1 + (vmpTemperatureCoeff / 100) * (minCellTempC - 25));
  const moduleVmpHotV = moduleProfile.vmpV * (1 + (vmpTemperatureCoeff / 100) * (maxCellTempC - 25));

  const maxModulesByDcVoltage = Math.floor(
    Math.min(inverter.maxDcVoltageV, moduleProfile.maxSystemVoltageV) * 0.98 / moduleVocColdV
  );
  const maxModulesByMpptVoltage = Math.floor(inverter.mpptMaxV / moduleVmpColdV);
  const maxModulesPerString = Math.max(0, Math.min(maxModulesByDcVoltage, maxModulesByMpptVoltage));
  const minModulesPerString = Math.max(1, Math.ceil(
    Math.max(inverter.mpptMinV, inverter.startupVoltageV) / moduleVmpHotV
  ));
  const mpptInputs = getInverterMpptInputs(inverter);
  const errors: string[] = [];
  const warnings: string[] = [];
  if (proposalInverterPhase(inverter.ratedAcKw) === "three_phase" && inverter.phase !== "three_phase") {
    errors.push("This proposal requires a three-phase inverter for an AC rating above 5 kW.");
  }

  const currentFactor = 1 + (siteInputs.rearCurrentGainPct ?? 0) / 100;
  const designImpA = moduleProfile.impA * currentFactor;
  const iscTempCoeff = moduleProfile.iscTempCoeffPctC ?? 0;
  const iscTemperatureFactor = 1 + Math.max(0,
    iscTempCoeff * (minCellTempC - 25), iscTempCoeff * (maxCellTempC - 25)
  ) / 100;
  const designIscA = moduleProfile.iscA * currentFactor * iscTemperatureFactor * SHORT_CIRCUIT_DESIGN_FACTOR;
  const { allocation: fullAllocation, usableStrings } = minModulesPerString <= maxModulesPerString
    ? allocateMppts(moduleCount, minModulesPerString, maxModulesPerString, mpptInputs, designImpA, designIscA, moduleProfile.watt)
    : { allocation: [] as number[][], usableStrings: [] as number[] };
  const mpptAllocation = fullAllocation.filter((rows) => rows.length > 0);
  const mpptAssignments = fullAllocation.flatMap((rows, index) =>
    rows.length > 0 ? [{ mppt: index + 1, stringSizes: rows }] : []
  );
  const stringSizes = mpptAllocation.flat();

  if (minModulesPerString > maxModulesPerString) {
    errors.push(`Module voltage needs at least ${minModulesPerString} modules/string for inverter start and MPPT operation, but cold-voltage limits allow at most ${maxModulesPerString}. Select a compatible module or inverter.`);
  } else if (stringSizes.length === 0) {
    const maxUsableModules = usableStrings.reduce((sum, count, index) => {
      const power = mpptInputs[index].maxPvPowerKw;
      const maxModules = maxModulesPerString * count;
      return sum + (power == null ? maxModules : Math.min(maxModules, Math.floor(power * 1_000 / moduleProfile.watt)));
    }, 0);
    const currentBlock = mpptInputs.flatMap((input, index) => {
      const reasons = [] as string[];
      if (designImpA > input.maxInputCurrentA) reasons.push(`design Imp ${round(designImpA)} A > ${input.maxInputCurrentA} A input-current limit`);
      if (input.maxInputCurrentPerStringA != null && designImpA > input.maxInputCurrentPerStringA) reasons.push(`design Imp ${round(designImpA)} A > ${input.maxInputCurrentPerStringA} A string-connector limit`);
      if (designIscA > input.maxShortCircuitCurrentA) reasons.push(`design Isc ${round(designIscA)} A > ${input.maxShortCircuitCurrentA} A short-circuit limit`);
      return reasons.length ? [`MPPT ${index + 1}: ${reasons.join(", ")}`] : [];
    });
    errors.push(
      `${moduleCount} modules cannot form valid strings. At ${minCellTempC}°C, this model permits ${minModulesPerString}–${maxModulesPerString} modules/string; usable MPPT inputs can carry at most ${maxUsableModules} modules (${usableStrings.reduce((sum, count) => sum + count, 0)} strings).${currentBlock.length ? ` ${currentBlock.join("; ")}.` : ""} Select an inverter with compatible MPPT current, voltage and string inputs, or revise the array capacity.`
    );
  }

  const maxParallelStringsPerMppt = Math.max(0, ...mpptAllocation.map((rows) => rows.length));
  const maxInputCurrentPerMpptA = round(maxParallelStringsPerMppt * designImpA, 2);
  const maxShortCircuitCurrentPerMpptA = round(maxParallelStringsPerMppt * designIscA, 2);
  if (inverter.maxPvPowerKw != null && actualDcKw > inverter.maxPvPowerKw) {
    errors.push("Actual DC array capacity exceeds the inverter maximum PV input power.");
  }
  if (dcAcRatio > allowedRatio) {
    errors.push("DC/AC ratio exceeds the selected inverter limit.");
  }

  const maxStringSize = stringSizes.length ? Math.max(...stringSizes) : 0;
  const minStringSize = stringSizes.length ? Math.min(...stringSizes) : 0;
  const maxStringVocColdV = round(maxStringSize * moduleVocColdV, 1);
  const minStringVmpHotV = round(minStringSize * moduleVmpHotV, 1);
  const roofClearanceFactor = DEFAULT_ROOF_CLEARANCE_FACTOR;
  const roofSpace = calculateEquipmentRoofSpace(moduleProfile, moduleCount, roofClearanceFactor);
  const moduleAreaM2 = round(roofSpace?.moduleAreaM2 ?? 0, 3);
  const requiredRoofAreaM2 = round(roofSpace?.planningAreaM2 ?? 0, 1);
  const requiredRoofAreaSqFt = round(roofSpace?.planningAreaSqFt ?? 0, 0);
  const surveyedArea = siteInputs.usableRoofAreaSqFt;
  const roofAreaCheck = surveyedArea == null || !roofSpace || moduleProfile.verification !== "verified"
    ? "pending"
    : surveyedArea >= roofSpace.planningAreaSqFt ? "fits_estimate" : "below_estimate";

  if (!temperaturesFromSite) warnings.push("Confirm site-specific design cell temperatures before issuing the final string design.");
  if (rearCurrentConfirmationPending) warnings.push("Confirm the bifacial rear-side current gain for this site.");
  if (roofAreaCheck === "below_estimate") warnings.push("Surveyed roof area is below the calculated planning area.");
  if (moduleProfile.verification !== "verified") {
    warnings.push("Module electrical values are an indicative design envelope; select a verified model datasheet.");
  } else if (moduleProfile.vmpTempCoeffPctC == null) {
    warnings.push("Hot/cold Vmp uses the module power temperature coefficient as an estimate; confirm the exact voltage curve before installation.");
  }
  if (inverter.verification !== "verified") {
    warnings.push("Inverter limits are indicative; select a verified exact inverter model.");
  }
  const connectorLimitUnverified = mpptAssignments.some(({ mppt }) => {
    const input = mpptInputs[mppt - 1];
    return input.strings > 1 && input.maxInputCurrentPerStringA == null;
  });
  if (connectorLimitUnverified) {
    warnings.push("The datasheet does not state the current limit of each physical string connector on a selected MPPT; obtain manufacturer confirmation before installation.");
  }
  if (stringSizes.length > 0 &&
      ((inverter.fullPowerMpptMinV != null && minStringVmpHotV < inverter.fullPowerMpptMinV) ||
       (inverter.fullPowerMpptMaxV != null && maxStringSize * moduleVmpColdV > inverter.fullPowerMpptMaxV))) {
    warnings.push("The string plan is within the MPPT operating range, but estimated string voltage can fall outside the inverter's full-power MPPT range.");
  }
  if (dcAcRatio < 1 || dcAcRatio > 1.5) {
    warnings.push(`DC/AC ratio ${dcAcRatio.toFixed(2)} needs engineering review.`);
  }

  const status: EquipmentEngineeringSnapshot["status"] =
    errors.length > 0
      ? "invalid"
      : moduleProfile.verification === "verified" && inverter.verification === "verified" && !connectorLimitUnverified
        ? "verified"
        : "indicative";

  return {
    engineVersion: EQUIPMENT_ENGINE_VERSION,
    calculatedAt: input.calculatedAt ?? new Date().toISOString(),
    status,
    module: moduleProfile,
    inverter,
    targetAcKw: round(targetAcKw, 3),
    targetDcKw,
    actualDcKw,
    dcAcRatio,
    moduleCount,
    minModulesPerString,
    maxModulesPerString,
    stringCount: status === "invalid" ? 0 : stringSizes.length,
    stringSizes: status === "invalid" ? [] : stringSizes,
    mpptAllocation: status === "invalid" ? [] : mpptAllocation,
    mpptAssignments: status === "invalid" ? [] : mpptAssignments,
    designCellTemperatures: { minC: minCellTempC, maxC: maxCellTempC },
    site: {
      inputs: siteInputs,
      temperaturesFromSite,
      rearCurrentConfirmationPending,
      designStringOperatingA: round(designImpA),
      designStringShortCircuitA: round(designIscA),
      roofAreaCheck,
    },
    moduleVocColdV: round(moduleVocColdV),
    moduleVmpColdV: round(moduleVmpColdV),
    moduleVmpHotV: round(moduleVmpHotV),
    maxStringVocColdV,
    minStringVmpHotV,
    maxParallelStringsPerMppt,
    maxInputCurrentPerMpptA,
    maxShortCircuitCurrentPerMpptA,
    moduleAreaM2,
    roofClearanceFactor,
    requiredRoofAreaM2,
    requiredRoofAreaSqFt,
    warnings,
    errors,
  };
}

function indicativeModuleEnvelope(watt: number): Omit<PvModuleProfile, "id" | "manufacturer" | "model"> {
  const band = watt >= 650
    ? { vocV: 47.6, vmpV: 39.8, cells: "132 half-cut", efficiencyPct: 22.4, widthMm: 1302, heightMm: 2390 }
    : watt >= 560
      ? { vocV: 51.8, vmpV: 43.4, cells: "144 half-cut", efficiencyPct: 22.1, widthMm: 1134, heightMm: 2279 }
      : watt >= 500
        ? { vocV: 49.8, vmpV: 41.8, cells: "144 half-cut", efficiencyPct: 21.3, widthMm: 1134, heightMm: 2278 }
        : { vocV: 41.8, vmpV: 35, cells: "108 half-cut", efficiencyPct: 20.8, widthMm: 1134, heightMm: 1722 };
  const impA = round(watt / band.vmpV, 2);
  return {
    watt,
    technology: "Datasheet-required module",
    vocV: band.vocV,
    vmpV: band.vmpV,
    impA,
    iscA: round(impA * 1.06, 2),
    vocTempCoeffPctC: -0.27,
    pmaxTempCoeffPctC: -0.35,
    maxSystemVoltageV: 1_500,
    efficiencyPct: band.efficiencyPct,
    widthMm: band.widthMm,
    heightMm: band.heightMm,
    cells: band.cells,
    verification: "indicative",
    revision: 1,
    source: { kind: "design_envelope" },
  };
}

export function buildIndicativeModuleProfile(input: {
  manufacturer?: string | null;
  model?: string | null;
  watt: number;
}): PvModuleProfile {
  const manufacturer = input.manufacturer?.trim() || "Unspecified";
  const watt = Math.max(100, Math.round(input.watt || 540));
  return {
    id: `indicative-${manufacturer.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${watt}`,
    manufacturer,
    model: input.model?.trim() || `${watt} W design envelope`,
    ...indicativeModuleEnvelope(watt),
  };
}

export function buildIndicativeInverterProfile(input: {
  manufacturer?: string | null;
  model?: string | null;
  ratedAcKw: number;
  phase?: "single_phase" | "three_phase";
}): InverterProfile {
  const ratedAcKw = Math.max(0.5, input.ratedAcKw || 5);
  const phase = proposalInverterPhase(ratedAcKw, input.phase) ?? "single_phase";
  const large = ratedAcKw > 20;
  const manufacturer = input.manufacturer?.trim() || "Unspecified";
  return {
    id: `indicative-${manufacturer.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${ratedAcKw}-${phase}`,
    manufacturer,
    model: input.model?.trim() || `${ratedAcKw} kW design envelope`,
    ratedAcKw,
    phase,
    maxPvPowerKw: round(ratedAcKw * 1.3, 2),
    maxDcVoltageV: large ? 1_100 : 600,
    startupVoltageV: large ? 250 : 120,
    mpptMinV: large ? 200 : 120,
    mpptMaxV: large ? 1_000 : 550,
    mpptCount: large ? Math.min(100, Math.max(2, Math.ceil(ratedAcKw / 15))) : 2,
    stringsPerMppt: large ? 2 : 1,
    maxInputCurrentPerMpptA: large ? 32 : 20,
    maxShortCircuitCurrentPerMpptA: large ? 48 : 25,
    maxDcAcRatio: 1.3,
    verification: "indicative",
    revision: 1,
    source: { kind: "design_envelope" },
  };
}
