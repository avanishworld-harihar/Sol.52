import type { InverterProfile } from "@/lib/equipment-engineering";

type Input = NonNullable<InverterProfile["mpptInputs"]>[number];
type InputRating = readonly [ports: number, operatingA: number, shortCircuitA: number];

function inputs(...ratings: InputRating[]): Input[] {
  return ratings.map(([strings, maxInputCurrentA, maxShortCircuitCurrentA]) => ({
    strings, maxInputCurrentA, maxShortCircuitCurrentA,
    ...(strings === 1 ? { maxInputCurrentPerStringA: maxInputCurrentA } : {}),
  }));
}

type Family = {
  manufacturer: string;
  phase: InverterProfile["phase"];
  application?: InverterProfile["application"];
  source: string;
  maxDcV: number;
  startV: number;
  mpptV: readonly [number, number];
  pvRatio?: number;
  datasheetDetails?: InverterProfile["datasheetDetails"];
};

function makeProfile(family: Family, model: string, ratedAcKw: number, mpptInputs: Input[], opts?: {
  id?: string;
  maxPvPowerKw?: number;
  maxPowerVoltage?: readonly [number, number];
  gridConnectionVoltageV?: number;
  reviewRequired?: boolean;
}): InverterProfile {
  const ratio = family.pvRatio;
  return {
    id: opts?.id ?? `${family.manufacturer.toLowerCase()}-${model.toLowerCase().replace(/[^a-z0-9-]+/g, "-")}`,
    manufacturer: family.manufacturer, model, ratedAcKw, phase: family.phase,
    application: family.application ?? "grid_tie",
    gridConnectionVoltageV: opts?.gridConnectionVoltageV,
    maxDcVoltageV: family.maxDcV, startupVoltageV: family.startV, mpptMinV: family.mpptV[0], mpptMaxV: family.mpptV[1],
    maxPvPowerKw: opts?.maxPvPowerKw ?? (ratio == null ? undefined : Math.round(ratedAcKw * ratio * 100) / 100),
    maxDcAcRatio: opts?.maxPvPowerKw != null ? Math.min(3, opts.maxPvPowerKw / ratedAcKw) : ratio,
    fullPowerMpptMinV: opts?.maxPowerVoltage?.[0], fullPowerMpptMaxV: opts?.maxPowerVoltage?.[1],
    mpptCount: mpptInputs.length, stringsPerMppt: Math.max(...mpptInputs.map((input) => input.strings)),
    maxInputCurrentPerMpptA: Math.max(...mpptInputs.map((input) => input.maxInputCurrentA)),
    maxShortCircuitCurrentPerMpptA: Math.max(...mpptInputs.map((input) => input.maxShortCircuitCurrentA)),
    mpptInputs,
    datasheetDetails: family.datasheetDetails,
    verification: opts?.reviewRequired || mpptInputs.some((input) => input.strings > 1 && input.maxInputCurrentPerStringA == null)
      ? "review_required" : "verified",
    revision: family.manufacturer === "Polycab" ? 2 : 1,
    source: { kind: "manufacturer_datasheet", url: family.source },
  };
}

const POLYCAB_CMS = "https://cms.polycab.com/media/";
const polycabSinglePhase = {
  manufacturer: "Polycab", phase: "single_phase", maxDcV: 550, startV: 50, mpptV: [40, 540], pvRatio: 1.5,
  datasheetDetails: { ingressProtection: "IP66", antiIslandingStandard: "IEC 62116", monitoring: "Integrated Wi-Fi" },
} as const;
const polycabThreePhase = {
  ...polycabSinglePhase, phase: "three_phase", maxDcV: 1100, startV: 180, mpptV: [160, 1000],
  datasheetDetails: { ingressProtection: "IP66", antiIslandingStandard: "IEC 62116" },
} as const;
const smallThreePhaseRatings = [5, 6, 8, 10] as const;

function polycabSinglePhaseModels(ratings: number[], mppts: number, source: string) {
  const family: Family = { ...polycabSinglePhase, source: POLYCAB_CMS + source };
  return ratings.map((rating) => {
    const model = `PSIS-${rating.toFixed(1).replace(".", "K")}${mppts === 2 ? "-2" : ""}`;
    return makeProfile(family, model, rating, inputs(...Array<InputRating>(mppts).fill([1, 20, 30])));
  });
}

const polycabSm3Sm4: Family = {
  ...polycabThreePhase, source: POLYCAB_CMS + "pxjltjfn/polycab_inverter_3ph_12kw-30kw_v4.pdf",
  datasheetDetails: undefined,
};
const POLYCAB_15K_SM3_SPEC = POLYCAB_CMS + "dtgfzdnv/psit15ksm3-spec-01.pdf";

const polycabCommercial: Family = {
  ...polycabThreePhase, startV: 200, mpptV: [180, 1000], datasheetDetails: undefined,
  source: POLYCAB_CMS + "mw5gvzsb/polycab_inverter_3ph_40kw-75kw_v3.pdf",
};
const polycabLarge: Family = {
  ...polycabCommercial, startV: 250, mpptV: [200, 1000],
  source: POLYCAB_CMS + "xhzbyoi1/polycab_inverter_3ph_100kw-125kw_v3.pdf",
};
const polycabUtility: Family = {
  ...polycabLarge, maxDcV: 1500, startV: 500, mpptV: [480, 1500], pvRatio: undefined,
  source: POLYCAB_CMS + "anpib3yn/polycab_inverter_3ph_350-320kw_v3.pdf",
};
const highCurrent: InputRating = [2, 40, 50];
const standardCurrent: InputRating = [2, 32, 45];

/** India grid-tie series from Polycab's current product brochures. Hybrid series have a different application. */
export const CURRENT_POLYCAB_GRID_TIE_MODELS = [
  ...polycabSinglePhaseModels([1, 2, 3, 3.6, 4], 1, "y5ea3ogh/polycab_inverter_1ph_1kw-4kw_v4.pdf"),
  ...polycabSinglePhaseModels([4.6, 5, 5.5, 6], 1, "sjtjwiu0/polycab_inverter_1ph_46kw-6kw_1mppt_v3.pdf"),
  ...polycabSinglePhaseModels([4.6, 5, 5.5, 6, 6.6], 2, "d04oorkz/polycab_inverter_1ph_46kw-66kw_2mppt_v3.pdf"),
  ...smallThreePhaseRatings.map((rating, index) => makeProfile({
    ...polycabThreePhase, source: POLYCAB_CMS + "2sbpacsk/polycab_inverter_3ph_5kw-10kw_1mppt_v3.pdf",
    datasheetDetails: { ...polycabThreePhase.datasheetDetails, peakEfficiencyPct: 97.8, monitoring: "Wi-Fi / GPRS / RS485 / LAN optional" },
  }, `PSIT-${rating}K-SM1R2`, rating, inputs([1, 20, 30]), { maxPowerVoltage: [[260, 850], [310, 850], [410, 850], [520, 850]][index] as [number, number] })),
  ...smallThreePhaseRatings.map((rating) => makeProfile({
    ...polycabThreePhase, source: POLYCAB_CMS + "exqddovi/polycab_inverter_3ph_5kw-10kw_2mppt_v3.pdf",
    datasheetDetails: { ...polycabThreePhase.datasheetDetails, peakEfficiencyPct: 98.2, monitoring: "RS485 · optional Wi-Fi / 4G / LAN" },
  }, `PSIT-${rating}K-SM2`, rating, inputs([1, 15, 20], [1, 15, 20]))),
  makeProfile(polycabSm3Sm4, "PSIT-12K-SM3", 12, inputs([1, 15, 20], [2, 30, 40])),
  {
    ...makeProfile({ ...polycabSm3Sm4, source: POLYCAB_15K_SM3_SPEC }, "PSIT-15K-SM3", 15,
      inputs([1, 15, 20], [2, 30, 40]), { maxPowerVoltage: [340, 850] }),
    revision: 3,
  },
  ...[20, 25].map((rating) => makeProfile(polycabSm3Sm4, `PSIT-${rating}K-SM4`, rating, inputs([2, 30, 40], [2, 30, 40]))),
  makeProfile(polycabSm3Sm4, "PSIT-30K-SM4", 30, inputs([2, 40, 50], [2, 30, 37.5])),
  ...[40, 50, 60].map((rating) => makeProfile(
    polycabCommercial, `PSIT-${rating}K-SM${rating === 40 ? 6 : 8}`, rating,
    inputs(highCurrent, ...Array<InputRating>(rating === 40 ? 2 : 3).fill(standardCurrent))
  )),
  makeProfile({ ...polycabCommercial, startV: 250, pvRatio: 2 }, "PSIT-75K-SM14", 75, inputs([4, 64, 72], [4, 64, 72], [3, 48, 54], [3, 48, 54])),
  ...[100, 110, 125].map((rating) => makeProfile(
    polycabLarge, `PSIT-${rating}K-SM${rating === 100 ? 16 : 18}`, rating,
    inputs(...Array<InputRating>(3).fill(highCurrent), ...Array<InputRating>(rating === 100 ? 5 : 6).fill(standardCurrent))
  )),
  ...[320, 350].flatMap((rating) => [true, false].map((high) => makeProfile(
    polycabUtility, `PSIT-${rating}K-${high ? "KH" : "K"}-UT`, rating === 350 ? 352 : rating,
    inputs(...Array<InputRating>(high ? 12 : 15).fill(high ? [2, 40, 60] : [2, 30, 50])),
    { gridConnectionVoltageV: 800 }
  ))),
];

export const CURRENT_POLYCAB_HYBRID_MODELS = [
  ...([3, 3.6, 5, 6] as const).map((rating) => makeProfile({
    ...polycabSinglePhase, application: "hybrid", maxDcV: 600, startV: 58, mpptV: [60, 550],
    pvRatio: 2, datasheetDetails: undefined,
    source: POLYCAB_CMS + "cw2gzhh1/hybrid-inverters_-1-phase-1-mppt_v4.pdf",
  }, `PHIS-${rating.toFixed(1).replace(".", "K")}-ESUQ`, rating, inputs(...Array<InputRating>(rating < 5 ? 1 : 2).fill([1, 20, 26])))),
  ...([5, 8, 10, 15, 20] as const).map((rating) => makeProfile({
    ...polycabThreePhase, application: "hybrid", maxDcV: 1000, mpptV: [150, 850],
    pvRatio: 2, datasheetDetails: undefined,
    source: POLYCAB_CMS + "olbne2ns/polycab-hybrid-inverters_3-phase_v1.pdf",
  }, `PHIT-${rating}K-ETLV`, rating, inputs(...Array<InputRating>(rating < 10 ? 2 : rating === 10 ? 3 : 4).fill([1, 20, 26])))),
];

const solisIndia: Family = {
  manufacturer: "Solis", phase: "three_phase", maxDcV: 1100, startV: 160, mpptV: [160, 1000], pvRatio: 1.5,
  source: "https://www.solisinverters.com/uploads/file/Solis_Inverter_S6-GR3P%283-10%29K02-NV-ND_Datasheet_IDN_V1%2C4_202507.pdf",
};
const waareeIndia: Family = {
  manufacturer: "Waaree", phase: "three_phase", maxDcV: 1100, startV: 140, mpptV: [140, 1000], pvRatio: 1.5,
  source: "https://www.waaree.com/upload/media/waaree_tg3_datasheet_2024_1767943740.pdf",
};
const sungrowIndia: Family = {
  manufacturer: "Sungrow", phase: "three_phase", maxDcV: 1000, startV: 180, mpptV: [160, 1000], pvRatio: 1.5,
  // The OEM manual limits the included connectors to 1000 V.
  source: "https://info-support.sungrowpower.com/product-materials/9d6fde1d-1b2a-456f-8c23-afebe931515e.pdf",
};
const havellsIndia: Family = {
  manufacturer: "Havells", phase: "three_phase", maxDcV: 1000, startV: 200, mpptV: [160, 960],
  source: "https://havells.com/media/wysiwyg/Manuals/Solar_Grid-Tie_Inverter.pdf",
  datasheetDetails: { ingressProtection: "IP65", antiIslandingStandard: "IEC 62116", monitoring: "RS485 · optional Wi-Fi / GPRS" },
};
const havellsNg: Family = {
  ...havellsIndia, maxDcV: 1100, startV: 160, mpptV: [140, 1000], pvRatio: 1.5,
};
const havellsSingle: Family = {
  ...havellsIndia, phase: "single_phase", maxDcV: 600, startV: 120, mpptV: [90, 580],
};
const havellsSingleNg: Family = {
  ...havellsSingle, startV: 90, mpptV: [80, 550], pvRatio: 1.5,
};
const growatt: Family = {
  manufacturer: "Growatt", phase: "three_phase", maxDcV: 1100, startV: 160, mpptV: [140, 1000], pvRatio: 1.5,
  source: "https://vn.growatt.com/upload/file/MOD_10-15KTL3-X_B%E1%BA%A3ng_Th%C3%B4ng_S%E1%BB%91_EN_202306.pdf",
};
const deye: Family = {
  manufacturer: "Deye", phase: "three_phase", maxDcV: 1100, startV: 140, mpptV: [120, 1000], pvRatio: 1.5,
  source: "https://www.deyeinverter.com/deyeinverter/2025/05/06/instructions_sun-3-12k-g06p3-eu-bm2-p1_20250506_en.pdf",
};

export const ADDITIONAL_GRID_TIE_MODELS = [
  ...[3, 4, 5, 6, 8, 9, 10].map((rating) => makeProfile(solisIndia, `S6-GR3P${rating}K02-NV-ND`, rating, inputs([1, 21, 26.5], [1, 21, 26.5]))),
  ...[3, 4, 5, 6, 8, 10, 12, 15, 17, 20, 23, 25].map((rating) => {
    const input: InputRating = rating <= 12 ? [1, 14, 18.2] : [2, 28, 36.4];
    return makeProfile(waareeIndia, `T${rating}-G3`, rating, inputs(input, input));
  }),
  ...[5, 6, 7, 8, 10, 12].map((rating) => makeProfile(sungrowIndia, `SG${rating < 10 ? rating.toFixed(1) : rating}RT-P2`, rating, [
    rating <= 6 ? inputs([1, 16, 20])[0]
      : { strings: 2, maxInputCurrentA: 32, maxShortCircuitCurrentA: 40, maxInputCurrentPerStringA: 16 },
    inputs([1, 16, 20])[0],
  ], { maxPowerVoltage: rating === 10 ? [320, 850] : rating === 12 ? [400, 850] : undefined })),
  ...([[5, 5500, 5.7, 7.32, 240], [6, 6600, 6.25, 8.78, 290], [8, 8800, 6.2, 11.71, 380], [10, 11000, 6.2, 14.63, 480]] as const)
    .map(([rating, model, inputPower, arrayPower, fullPowerMinimum]) => makeProfile(
      havellsIndia, `Enviro GTi ${model}TX`, rating,
      inputs([1, 11, 14], [1, 11, 14]).map((input) => ({ ...input, maxPvPowerKw: inputPower })),
      { maxPvPowerKw: Math.min(arrayPower, 2 * inputPower), maxPowerVoltage: [fullPowerMinimum, 850] }
    )),
  ...([[5, 5500, 240, 98.4], [8, 8800, 380, 98.5], [10, 11000, 420, 98.5]] as const).map(([rating, model, fullPowerMinimum, efficiency]) => makeProfile(
    { ...havellsNg, datasheetDetails: { ...havellsNg.datasheetDetails, peakEfficiencyPct: efficiency } },
    `Enviro GTi ${model} TX-NG`, rating, inputs([1, 15, 22.5], [1, 15, 22.5]),
    { maxPowerVoltage: [fullPowerMinimum, 850] }
  )),
  ...([[4, 5.32, 200], [5, 6.65, 250], [6, 7.98, 300]] as const).map(([rating, arrayPower, fullPowerMinimum]) => makeProfile(
    havellsSingle, `Enviro GTi ${rating * 1000} D`, rating,
    inputs([1, 11, 13.2], [1, 11, 13.2]).map((input) => ({ ...input, maxPvPowerKw: 3.5 })),
    { maxPvPowerKw: Math.min(arrayPower, 7), maxPowerVoltage: [fullPowerMinimum, 520] }
  )),
  ...([[4, 3.5, 200, 98.2], [5, 3.75, 210, 98.4], [6, 4.5, 260, 98.4]] as const).map(([rating, inputPower, fullPowerMinimum, efficiency]) => makeProfile(
    { ...havellsSingleNg, datasheetDetails: { ...havellsSingleNg.datasheetDetails, peakEfficiencyPct: efficiency } },
    `Enviro GTi ${rating * 1000} D-NG`, rating,
    inputs([1, 15, 22.5], [1, 15, 22.5]).map((input) => ({ ...input, maxPvPowerKw: inputPower })),
    { maxPowerVoltage: [fullPowerMinimum, 500] }
  )),
  makeProfile({
    manufacturer: "VSOLE", phase: "three_phase", maxDcV: 1000, startV: 200, mpptV: [180, 1000],
    source: "https://www.vsolesolar.com/wp-content/uploads/2025/04/Vsole-Brochure-final.pdf",
  }, "VS-122T", 12, inputs([1, 20, 30], [1, 20, 30]), { maxPvPowerKw: 14.4 }),
  makeProfile(growatt, "MOD 10KTL3-X", 10, inputs([1, 13, 16], [1, 13, 16])),
  ...[3, 4, 5, 6, 7, 8, 9, 10, 12].map((rating) => makeProfile(
    deye, `SUN-${rating}K-G06P3-EU-BM2-P1`, rating, inputs([1, 20, 30], [1, 20, 30]),
    { maxPowerVoltage: [rating <= 6 ? 350 : 480, 850] }
  )),
];
