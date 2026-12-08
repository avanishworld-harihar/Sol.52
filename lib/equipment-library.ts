import { z } from "zod";
import { ADDITIONAL_GRID_TIE_MODELS, CURRENT_POLYCAB_GRID_TIE_MODELS, CURRENT_POLYCAB_HYBRID_MODELS } from "@/lib/equipment-catalog-inverters";
import {
  buildIndicativeInverterProfile,
  buildIndicativeModuleProfile,
  inverterProfileSchema,
  proposalInverterPhase,
  pvModuleProfileSchema,
  type InverterProfile,
  type PvModuleProfile,
} from "@/lib/equipment-engineering";

export const equipmentSourceStateSchema = z.object({
  equipmentId: z.string().min(1).max(120),
  url: z.string().url(),
  checkedAt: z.string(),
  contentHash: z.string().optional(),
  status: z.enum(["current", "changed", "review_required", "fetch_failed"]),
  message: z.string().max(500).optional(),
  parserVersion: z.string().max(40).optional(),
  extractedFields: z.array(z.string().max(80)).max(40).optional(),
  candidate: z.object({
    kind: z.enum(["module", "inverter"]),
    confidence: z.number().min(0).max(1),
    extractedAt: z.string(),
    changedFields: z.array(z.string().max(80)).max(40),
    profile: z.union([pvModuleProfileSchema, inverterProfileSchema]),
  }).optional(),
});

export const equipmentAvailabilitySchema = z.object({
  status: z.enum(["active", "availability_pending", "discontinued"]),
  evidenceUrl: z.string().url().refine((url) => url.startsWith("https://"), "Use an HTTPS evidence link."),
  note: z.string().trim().min(1).max(500),
  checkedAt: z.string().datetime().optional(),
});

export const equipmentLibrarySchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().min(1),
  modules: z.array(pvModuleProfileSchema).max(2_000),
  inverters: z.array(inverterProfileSchema).max(2_000),
  availability: z.record(z.string().min(1).max(120), equipmentAvailabilitySchema).optional(),
  pendingInverters: z.array(z.object({
    manufacturer: z.string(),
    model: z.string(),
    ratedAcKw: z.number().positive(),
    reason: z.string(),
    sourceUrl: z.string().url(),
  })).max(200).default([]),
  sources: z.array(equipmentSourceStateSchema).max(4_000).default([]),
  lastSyncedAt: z.string().nullable().default(null),
});

export type EquipmentLibrary = z.infer<typeof equipmentLibrarySchema>;
export type EquipmentSourceState = z.infer<typeof equipmentSourceStateSchema>;

const WAAREE_BIN03_SOURCE =
  "https://waaree.com/wp-content/uploads/2024/02/ELITE-SERIES-BiN-03-680-715-WEL-EPD-680-715-132-BiN-HC-07-03.01.2025.pdf";

// STC rows and dimensions from Waaree's BiN-03 datasheet (revision 07, 03.01.2025).
const waareeBin03Modules: PvModuleProfile[] = [
  [700, 40.49, 17.29, 18.31, 48.58, 22.53],
  [710, 40.9, 17.36, 18.39, 48.97, 22.86],
].map(([watt, vmpV, impA, iscA, vocV, efficiencyPct]) => ({
  id: `waaree-bin-03-${watt}`,
  manufacturer: "Waaree",
  model: `BiN-03-${watt}`,
  watt,
  technology: "N-Type TOPCon bifacial dual-glass",
  vocV,
  vmpV,
  iscA,
  impA,
  vocTempCoeffPctC: -0.26,
  iscTempCoeffPctC: 0.046,
  pmaxTempCoeffPctC: -0.3,
  maxSystemVoltageV: 1_500,
  efficiencyPct,
  widthMm: 1_303,
  heightMm: 2_384,
  cells: "132 half-cut",
  performanceWarranty: { firstYearPct: 99, termYears: 30, termEndPct: 87.4 },
  verification: "verified",
  revision: 2,
  source: { kind: "manufacturer_datasheet", url: WAAREE_BIN03_SOURCE },
}));

const WAAREE_BIN08_SOURCE =
  "https://waaree.com/upload/media/elite_series_bin_08_565_600_wel_epd_565_600_144_bin_hc_09_03012025_1756378918.pdf";

const waareeBin08Rows = [
  [565, 43.56, 12.97, 51.9, 13.75, 21.87],
  [570, 43.71, 13.04, 52.1, 13.81, 22.07],
  [575, 43.86, 13.11, 52.3, 13.87, 22.26],
  [580, 44.01, 13.18, 52.5, 13.93, 22.45],
  [585, 44.15, 13.25, 52.7, 13.99, 22.65],
  [590, 44.29, 13.32, 52.9, 14.05, 22.84],
  [595, 44.44, 13.39, 53.1, 14.11, 23.03],
  [600, 44.61, 13.45, 53.3, 14.17, 23.23],
] as const;

const waareeBin08Modules: PvModuleProfile[] = waareeBin08Rows.map(
  ([watt, vmpV, impA, vocV, iscA, efficiencyPct]) => ({
    id: `waaree-bin-08-${watt}`,
    manufacturer: "Waaree",
    model: `BiN-08-${watt}`,
    watt,
    technology: "N-Type TOPCon bifacial dual-glass",
    vocV,
    vmpV,
    iscA,
    impA,
    vocTempCoeffPctC: -0.26,
    iscTempCoeffPctC: 0.046,
    pmaxTempCoeffPctC: -0.3,
    maxSystemVoltageV: 1_500,
    efficiencyPct,
    widthMm: 1_134,
    heightMm: 2_278,
    cells: "144 half-cut",
    performanceWarranty: { firstYearPct: 99, termYears: 30, termEndPct: 87.4 },
    verification: "verified",
    revision: 1,
    source: { kind: "manufacturer_datasheet", url: WAAREE_BIN08_SOURCE },
  })
);

const ADANI_SHINE_SOURCE =
  "https://www.adanisolar.com/-/media/Project/AdaniSolar/Downloads/pdf/newdatasheet1/Shine-TOPCon-G2G-modules-Gen-II.pdf";

const adaniShineModules: PvModuleProfile[] = [
  [575, 43.78, 13.14, 52.3, 13.89, 22.3],
  [580, 43.98, 13.19, 52.5, 13.95, 22.5],
].map(([watt, vmpV, impA, vocV, iscA, efficiencyPct]) => ({
  id: `adani-shine-asb-m10-144-${watt}`,
  manufacturer: "Adani Solar",
  model: `ASB-M10-144-${watt}`,
  watt,
  technology: "N-Type TOPCon bifacial dual-glass",
  vocV,
  vmpV,
  iscA,
  impA,
  vocTempCoeffPctC: -0.24,
  pmaxTempCoeffPctC: -0.32,
  maxSystemVoltageV: 1_500,
  efficiencyPct,
  widthMm: 1_133,
  heightMm: 2_278,
  cells: "144 half-cut",
  verification: "verified",
  revision: 1,
  source: { kind: "manufacturer_datasheet", url: ADANI_SHINE_SOURCE },
}));

const sungrowMg5rl: InverterProfile = {
  id: "sungrow-mg5rl",
  manufacturer: "Sungrow",
  model: "MG5RL",
  ratedAcKw: 5,
  phase: "single_phase",
  maxPvPowerKw: 10,
  maxDcVoltageV: 500,
  startupVoltageV: 50,
  mpptMinV: 40,
  mpptMaxV: 425,
  mpptCount: 2,
  stringsPerMppt: 1,
  maxInputCurrentPerMpptA: 20,
  maxShortCircuitCurrentPerMpptA: 25,
  maxDcAcRatio: 1.6,
  verification: "verified",
  revision: 1,
  source: {
    kind: "manufacturer_datasheet",
    url: "https://info-support.sungrowpower.com/datasheet-materials/de58dcf3-84b9-4f96-af76-f00a9df37dfa.pdf",
  },
};

const sungrowSg5RsL: InverterProfile = {
  id: "sungrow-sg5-0rs-l",
  manufacturer: "Sungrow",
  model: "SG5.0RS-L",
  ratedAcKw: 5,
  phase: "single_phase",
  maxPvPowerKw: 7.5,
  maxDcVoltageV: 600,
  startupVoltageV: 50,
  mpptMinV: 40,
  mpptMaxV: 560,
  mpptCount: 2,
  stringsPerMppt: 1,
  maxInputCurrentPerMpptA: 16,
  maxShortCircuitCurrentPerMpptA: 20,
  maxDcAcRatio: 1.5,
  datasheetDetails: {
    peakEfficiencyPct: 97.9,
    ingressProtection: "IP65",
    antiIslandingStandard: "IEC 62116",
    monitoring: "WLAN · iSolarCloud",
  },
  verification: "verified",
  revision: 1,
  source: {
    kind: "manufacturer_datasheet",
    url: "https://info-support.sungrowpower.com/application/pdf/2023/07/03/DS_20230617_SG4.0_5.0_6.0RS-L_Datasheet_V13_EN%EF%BC%88India%EF%BC%89.pdf",
  },
};

const sungrowSg110cx: InverterProfile = {
  id: "sungrow-sg110cx",
  manufacturer: "Sungrow",
  model: "SG110CX",
  ratedAcKw: 110,
  phase: "three_phase",
  maxPvPowerKw: 143,
  maxDcVoltageV: 1_100,
  startupVoltageV: 250,
  mpptMinV: 200,
  mpptMaxV: 1_000,
  mpptCount: 9,
  stringsPerMppt: 2,
  maxInputCurrentPerMpptA: 26,
  maxShortCircuitCurrentPerMpptA: 40,
  maxDcAcRatio: 1.3,
  verification: "verified",
  revision: 1,
  source: {
    kind: "manufacturer_datasheet",
    url: "https://en.sungrowpower.com/upload/documentFile/DS_SG110CX%20Datasheet_V14_EN.pdf.pdf",
  },
};


// Polycab's older 4G brochure lists 15 and 17 kW PSIT models with 22 A per MPPT.
// A connector rating and present-day availability still need confirmation.
const POLYCAB_4G_SOURCE = "https://cms.polycab.com/media/mgwapcun/polycab-solar-catalogue.pdf";
const POLYCAB_4G_AVAILABILITY = {
  status: "availability_pending",
  evidenceUrl: POLYCAB_4G_SOURCE,
  note: "Listed in the older 4G brochure. Confirm local availability and the current limit of the exact string connector with Polycab.",
} as const;
const polycabPsit17kLegacy: InverterProfile = {
  id: "polycab-psit-17k-4g-legacy",
  manufacturer: "Polycab",
  model: "PSIT-17K",
  ratedAcKw: 17,
  phase: "three_phase",
  maxPvPowerKw: 20.4,
  maxDcVoltageV: 1_000,
  startupVoltageV: 180,
  mpptMinV: 160,
  mpptMaxV: 850,
  mpptCount: 2,
  stringsPerMppt: 2,
  maxInputCurrentPerMpptA: 22,
  maxShortCircuitCurrentPerMpptA: 34.3,
  mpptInputs: [
    { strings: 2, maxInputCurrentA: 22, maxShortCircuitCurrentA: 34.3 },
    { strings: 2, maxInputCurrentA: 22, maxShortCircuitCurrentA: 34.3 },
  ],
  verification: "review_required",
  revision: 1,
  source: {
    kind: "manufacturer_datasheet",
    url: POLYCAB_4G_SOURCE,
  },
};
const polycabPsit15kLegacy: InverterProfile = {
  ...polycabPsit17kLegacy,
  id: "polycab-psit-15k-4g-legacy",
  model: "PSIT-15K",
  ratedAcKw: 15,
  maxPvPowerKw: 18,
};

// India-market 15 kW model: 21 A single-string input on the second MPPT.
// Source: Solis India S5-GR3P(12-25)K-IN flyer, revision 2.1.
const solisS5Gr3p15k21a: InverterProfile = {
  id: "solis-s5-gr3p15k-21a",
  manufacturer: "Solis",
  model: "S5-GR3P15K(21A)",
  ratedAcKw: 15,
  phase: "three_phase",
  maxPvPowerKw: 22.5,
  maxDcVoltageV: 1_100,
  startupVoltageV: 160,
  mpptMinV: 160,
  mpptMaxV: 1_000,
  mpptCount: 2,
  stringsPerMppt: 2,
  maxInputCurrentPerMpptA: 32,
  maxShortCircuitCurrentPerMpptA: 40,
  mpptInputs: [
    { strings: 2, maxInputCurrentA: 32, maxShortCircuitCurrentA: 40, maxInputCurrentPerStringA: 21 },
    { strings: 1, maxInputCurrentA: 21, maxShortCircuitCurrentA: 26.3, maxInputCurrentPerStringA: 21 },
  ],
  maxDcAcRatio: 1.5,
  verification: "verified",
  revision: 1,
  source: {
    kind: "manufacturer_datasheet",
    url: "https://www.solisinverters.com/uploads/file/S5-GR3P(12-25)K-IN-Flyer-V2,1.pdf",
  },
};

const GOODWE_SDT_G3_INDIA_SOURCE =
  "https://en.goodwe.com/Public/Uploads/uploadfile/files/20250630/GW_SDT-G3_Datasheet-EN-IN.pdf";

// GoodWe's India-market SDT G3 sheet specifies 22 A per PV string; 12–20 kW
// models have asymmetric 2/1 string inputs and 32/22 A MPPT current limits.
const goodweSdtG3Models: InverterProfile[] = [8, 10, 12, 15, 17, 20].map((ratingKw) => {
  const dualInput = ratingKw >= 12;
  return {
    id: `goodwe-gw${ratingKw}k-sdt-30`,
    manufacturer: "GoodWe",
    model: `GW${ratingKw}K-SDT-30`,
    ratedAcKw: ratingKw,
    phase: "three_phase",
    maxDcVoltageV: 1_100,
    startupVoltageV: 160,
    mpptMinV: 140,
    mpptMaxV: 1_000,
    mpptCount: 2,
    stringsPerMppt: dualInput ? 2 : 1,
    maxInputCurrentPerMpptA: dualInput ? 32 : 22,
    maxShortCircuitCurrentPerMpptA: dualInput ? 40 : 27.5,
    mpptInputs: [
      {
        strings: dualInput ? 2 : 1,
        maxInputCurrentA: dualInput ? 32 : 22,
        maxShortCircuitCurrentA: dualInput ? 40 : 27.5,
        maxInputCurrentPerStringA: 22,
      },
      {
        strings: 1,
        maxInputCurrentA: 22,
        maxShortCircuitCurrentA: 27.5,
        maxInputCurrentPerStringA: 22,
      },
    ],
    maxDcAcRatio: 1.5,
    verification: "verified" as const,
    revision: 1,
    source: { kind: "manufacturer_datasheet" as const, url: GOODWE_SDT_G3_INDIA_SOURCE },
  };
});

const FRONIUS_VERTO_SOURCE =
  "https://manuals.fronius.com/html/4204260531/en-US.html";

// The official Fronius operating manual lists 28 A per MPPT and per string.
// MPPT 1 has two connectors, but their combined current remains capped at 28 A.
const froniusVertoModels: InverterProfile[] = [
  { ratingKw: 15, maxPvPowerKw: 22.5, mpptMinV: 210 },
  { ratingKw: 17.5, maxPvPowerKw: 26.25, mpptMinV: 245 },
  { ratingKw: 20, maxPvPowerKw: 30, mpptMinV: 275 },
].map(({ ratingKw, maxPvPowerKw, mpptMinV }) => ({
  id: `fronius-verto-${ratingKw.toString().replace(".", "-")}`,
  manufacturer: "Fronius",
  model: `Verto ${ratingKw.toFixed(1)}`,
  ratedAcKw: ratingKw,
  phase: "three_phase",
  maxPvPowerKw,
  maxDcVoltageV: 1_000,
  startupVoltageV: 150,
  mpptMinV,
  mpptMaxV: 870,
  mpptCount: 3,
  stringsPerMppt: 2,
  maxInputCurrentPerMpptA: 28,
  maxShortCircuitCurrentPerMpptA: 50,
  mpptInputs: [
    { strings: 2, maxInputCurrentA: 28, maxShortCircuitCurrentA: 50, maxInputCurrentPerStringA: 28 },
    { strings: 1, maxInputCurrentA: 28, maxShortCircuitCurrentA: 50, maxInputCurrentPerStringA: 28 },
    { strings: 1, maxInputCurrentA: 28, maxShortCircuitCurrentA: 50, maxInputCurrentPerStringA: 28 },
  ],
  maxDcAcRatio: 1.5,
  verification: "verified",
  revision: 1,
  source: { kind: "manufacturer_page", url: FRONIUS_VERTO_SOURCE },
}));

// Growatt's published MID XH manual specifies the 15 kW electrical table;
// its current product page independently confirms 16 A maximum per string:
// https://en.growatt.com/products/mid-11-30ktl3-xh
const growattMid15Ktl3Xh: InverterProfile = {
  id: "growatt-mid-15ktl3-xh",
  manufacturer: "Growatt",
  model: "MID 15KTL3-XH",
  ratedAcKw: 15,
  phase: "three_phase",
  maxPvPowerKw: 30,
  maxDcVoltageV: 1_100,
  startupVoltageV: 200,
  mpptMinV: 160,
  mpptMaxV: 1_000,
  mpptCount: 2,
  stringsPerMppt: 2,
  maxInputCurrentPerMpptA: 32,
  maxShortCircuitCurrentPerMpptA: 40,
  mpptInputs: [
    { strings: 2, maxInputCurrentA: 32, maxShortCircuitCurrentA: 40, maxInputCurrentPerStringA: 16 },
    { strings: 2, maxInputCurrentA: 32, maxShortCircuitCurrentA: 40, maxInputCurrentPerStringA: 16 },
  ],
  maxDcAcRatio: 2,
  verification: "verified",
  revision: 1,
  source: {
    kind: "manufacturer_datasheet",
    url: "https://nl.growatt.com/upload/file/MID_11-30KTL3-XH_User_Manual_EN_202307.pdf",
  },
};

// The sources below document exact 15 kW models and MPPT limits but omit a
// separate current limit for every physical connector. A review is required
// before these models can be treated as installation-ready alternatives.
const further15KwModelsNeedingReview: InverterProfile[] = [
  {
    id: "sungrow-sg15rt-p2",
    manufacturer: "Sungrow",
    model: "SG15RT-P2",
    ratedAcKw: 15,
    phase: "three_phase",
    maxPvPowerKw: 22.5,
    maxDcVoltageV: 1_100,
    startupVoltageV: 180,
    mpptMinV: 160,
    mpptMaxV: 1_000,
    mpptCount: 2,
    stringsPerMppt: 2,
    maxInputCurrentPerMpptA: 32,
    maxShortCircuitCurrentPerMpptA: 40,
    maxDcAcRatio: 1.5,
    verification: "review_required",
    revision: 1,
    source: { kind: "manufacturer_datasheet", url: "https://info-support.sungrowpower.com/application/pdf/2023/11/24/DS_20231113_SG15_17_20RT-P2_Datasheet_V2_EN.pdf" },
  },
  {
    id: "havells-enviro-gti-15000tng",
    manufacturer: "Havells",
    model: "ENVIRO GTi 15000TNG",
    ratedAcKw: 15,
    phase: "three_phase",
    maxPvPowerKw: 19.95,
    maxDcVoltageV: 1_000,
    startupVoltageV: 200,
    mpptMinV: 160,
    mpptMaxV: 960,
    mpptCount: 2,
    stringsPerMppt: 2,
    maxInputCurrentPerMpptA: 21,
    maxShortCircuitCurrentPerMpptA: 30,
    mpptInputs: [
      { strings: 2, maxInputCurrentA: 21, maxShortCircuitCurrentA: 30 },
      { strings: 1, maxInputCurrentA: 11, maxShortCircuitCurrentA: 15, maxInputCurrentPerStringA: 11 },
    ],
    verification: "review_required",
    revision: 1,
    source: { kind: "manufacturer_datasheet", url: "https://havellspowerplus.havells.com/NotificationUpload/131_flashAttachment.pdf" },
  },
  {
    id: "deye-sun-15k-g06p3-eu-bm2",
    manufacturer: "Deye",
    model: "SUN-15K-G06P3-EU-BM2",
    ratedAcKw: 15,
    phase: "three_phase",
    maxPvPowerKw: 22.5,
    maxDcVoltageV: 1_100,
    startupVoltageV: 140,
    mpptMinV: 120,
    mpptMaxV: 1_000,
    mpptCount: 2,
    stringsPerMppt: 2,
    maxInputCurrentPerMpptA: 26,
    maxShortCircuitCurrentPerMpptA: 39,
    mpptInputs: [
      { strings: 1, maxInputCurrentA: 13, maxShortCircuitCurrentA: 19.5, maxInputCurrentPerStringA: 13 },
      { strings: 2, maxInputCurrentA: 26, maxShortCircuitCurrentA: 39 },
    ],
    maxDcAcRatio: 1.5,
    // This is an EU variant; India-market availability also needs confirmation.
    verification: "review_required",
    revision: 1,
    source: { kind: "manufacturer_datasheet", url: "https://www.deyeinverter.com/deyeinverter/2025/05/21/%E3%80%90b%E3%80%91datasheet_sun-3-15k-g06p3-eu-bm2_20250520_en.pdf" },
  },
  {
    id: "delta-m15a-220",
    manufacturer: "Delta",
    model: "M15A_220",
    ratedAcKw: 15,
    phase: "three_phase",
    maxPvPowerKw: 19.7,
    maxDcVoltageV: 1_000,
    // Delta states ">250 V". Round upward to the next whole volt for safety.
    startupVoltageV: 251,
    mpptMinV: 200,
    mpptMaxV: 1_000,
    mpptCount: 2,
    stringsPerMppt: 2,
    maxInputCurrentPerMpptA: 25,
    maxShortCircuitCurrentPerMpptA: 50,
    verification: "review_required",
    revision: 1,
    source: { kind: "manufacturer_datasheet", url: "https://filecenter.deltaww.com/Products/download/05/0501/Products-202409181020308767.pdf" },
  },
];

const additionalModuleBrands = [
  "Vikram Solar",
  "RenewSys",
  "LONGi",
  "Jinko Solar",
  "Tata Power Solar",
  "Rayzon Solar",
  "Premier Energies",
] as const;
const additionalModuleWatts = [540, 550, 575, 580, 590, 600, 610, 625] as const;

/**
 * Brand-aware design envelopes make additional manufacturers selectable today,
 * without presenting guessed electrical values as manufacturer-verified data.
 * The sync/review pipeline can replace each stable id with an approved datasheet
 * revision later, without changing saved proposal selections.
 */
const additionalIndicativeModules: PvModuleProfile[] = additionalModuleBrands.flatMap((manufacturer) =>
  additionalModuleWatts.map((watt) =>
    buildIndicativeModuleProfile({ manufacturer, model: `${watt} W design envelope`, watt })
  )
);


export const BUILT_IN_EQUIPMENT_LIBRARY: EquipmentLibrary = equipmentLibrarySchema.parse({
  schemaVersion: 1,
  revision: 2,
  modules: [
    ...waareeBin03Modules,
    ...waareeBin08Modules,
    ...adaniShineModules,
    ...additionalIndicativeModules,
  ],
  inverters: [
    ...CURRENT_POLYCAB_GRID_TIE_MODELS,
    ...CURRENT_POLYCAB_HYBRID_MODELS,
    polycabPsit15kLegacy,
    polycabPsit17kLegacy,
    ...ADDITIONAL_GRID_TIE_MODELS,
    sungrowMg5rl,
    sungrowSg5RsL,
    sungrowSg110cx,
    solisS5Gr3p15k21a,
    ...goodweSdtG3Models,
    ...froniusVertoModels,
    growattMid15Ktl3Xh,
    ...further15KwModelsNeedingReview,
  ],
  pendingInverters: [
    {
      manufacturer: "Luminous", model: "NXI T310", ratedAcKw: 10,
      reason: "Maximum DC short-circuit current and number of inputs per MPPT need confirmation.",
      sourceUrl: "https://www.luminousindia.com/static/edge/public/2026-08/166c0a55-f924-4817-91d5-974ea22a48ca.pdf",
    },
    {
      manufacturer: "VSOLE", model: "VS-102T", ratedAcKw: 10,
      reason: "OEM sheets disagree on tracker and input limits. Confirm the supplied revision.",
      sourceUrl: "https://www.vsolesolar.com/storage/downloads/documents/1791550351_xyKfLYbx_vsole-solar-data-sheet-three-phase-10-kw.pdf",
    },
  ],
  sources: [],
  availability: {
    [polycabPsit15kLegacy.id]: POLYCAB_4G_AVAILABILITY,
    [polycabPsit17kLegacy.id]: POLYCAB_4G_AVAILABILITY,
  },
  lastSyncedAt: null,
});

export function isEquipmentDiscontinued(library: EquipmentLibrary | null | undefined, equipmentId: string): boolean {
  return library?.availability?.[equipmentId]?.status === "discontinued";
}

export function setEquipmentAvailability(
  library: EquipmentLibrary,
  equipmentId: string,
  availability: z.infer<typeof equipmentAvailabilitySchema>
): EquipmentLibrary {
  if (![...library.modules, ...library.inverters].some((entry) => entry.id === equipmentId)) {
    throw new Error("Equipment profile not found.");
  }
  return equipmentLibrarySchema.parse({
    ...library,
    revision: library.revision + 1,
    availability: { ...library.availability, [equipmentId]: availability },
  });
}

function norm(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function equipmentModelKey(value?: string | null): string {
  return norm(value).replace(/ /g, "");
}

export function equipmentManufacturerKey(value: string | null | undefined): string {
  const key = norm(value)
    .replace(/\b(?:solar|energies|energy|power|limited|ltd|pvt|private)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return key === "vesole" || key === "v sole" ? "vsole" : key;
}

export function resolveModuleProfile(
  library: EquipmentLibrary,
  input: { catalogId?: string | null; manufacturer?: string | null; model?: string | null; watt: number }
): PvModuleProfile {
  const byId = input.catalogId
    ? library.modules.find((entry) => entry.id === input.catalogId)
    : undefined;
  const manufacturer = equipmentManufacturerKey(input.manufacturer);
  const model = equipmentModelKey(input.model);
  const fitsModule = (entry: PvModuleProfile) => entry.watt === Math.round(input.watt) &&
    (!manufacturer || manufacturer === "unspecified" || equipmentManufacturerKey(entry.manufacturer) === manufacturer);
  if (byId && !isEquipmentDiscontinued(library, byId.id) && fitsModule(byId)) return byId;
  const knownModel = library.modules.some((entry) => model && equipmentModelKey(entry.model) === model);
  const exact = library.modules.find(
    (entry) =>
      !isEquipmentDiscontinued(library, entry.id) && fitsModule(entry) &&
      (model ? equipmentModelKey(entry.model) === model : library.availability?.[entry.id]?.status !== "availability_pending")
  );
  const auto = !model || knownModel || input.catalogId
    ? library.modules.find((entry) => fitsModule(entry) && entry.verification === "verified" &&
        !isEquipmentDiscontinued(library, entry.id) && library.availability?.[entry.id]?.status !== "availability_pending")
    : undefined;
  return exact ?? auto ?? buildIndicativeModuleProfile({ ...input, model: knownModel || input.catalogId ? undefined : input.model });
}

type InverterSelection = {
  catalogId?: string | null;
  manufacturer?: string | null;
  model?: string | null;
  ratedAcKw: number;
  phase?: InverterProfile["phase"];
};

export function matchingInverterProfiles(library: EquipmentLibrary, input: InverterSelection): InverterProfile[] {
  const manufacturer = equipmentManufacturerKey(input.manufacturer);
  const model = equipmentModelKey(input.model);
  const phase = proposalInverterPhase(input.ratedAcKw, input.phase);
  const candidates = library.inverters.filter((entry) =>
    !isEquipmentDiscontinued(library, entry.id) &&
    entry.source.kind !== "design_envelope" &&
    (entry.application !== "hybrid" || entry.id === input.catalogId || (model && equipmentModelKey(entry.model) === model)) &&
    (entry.gridConnectionVoltageV == null || entry.gridConnectionVoltageV <= 500) &&
    (!phase || entry.phase === phase) &&
    Math.abs(entry.ratedAcKw - input.ratedAcKw) < 0.001
  );
  const byId = candidates.find((entry) => entry.id === input.catalogId);
  if (byId && (!manufacturer || manufacturer === "unspecified" || equipmentManufacturerKey(byId.manufacturer) === manufacturer)) return [byId];
  const byMake = candidates.filter((entry) => !manufacturer || manufacturer === "unspecified" ||
    equipmentManufacturerKey(entry.manufacturer) === manufacturer);
  const named = byMake.find((entry) => model && equipmentModelKey(entry.model) === model);
  if (named) return [named];
  // A model name which is absent from the catalog is a request for review.
  // A known model that no longer matches the quote can be replaced by the same make.
  if (model && !input.catalogId && !library.inverters.some((entry) => equipmentModelKey(entry.model) === model)) return [];
  return byMake.filter((entry) => library.availability?.[entry.id]?.status !== "availability_pending")
    .sort((a, b) => Number(b.verification === "verified") - Number(a.verification === "verified"));
}

export function resolveInverterProfile(library: EquipmentLibrary, input: InverterSelection): InverterProfile {
  return matchingInverterProfiles(library, input)[0] ?? buildIndicativeInverterProfile({
    ...input,
    model: input.catalogId || library.inverters.some((entry) => equipmentModelKey(entry.model) === equipmentModelKey(input.model)) ? undefined : input.model,
  });
}

export function mergeEquipmentLibraries(
  base: EquipmentLibrary,
  incoming: Pick<EquipmentLibrary, "modules" | "inverters">
): EquipmentLibrary {
  const moduleMap = new Map(base.modules.map((entry) => [entry.id, entry]));
  const inverterMap = new Map(base.inverters.map((entry) => [entry.id, entry]));
  incoming.modules.forEach((entry) => moduleMap.set(entry.id, pvModuleProfileSchema.parse(entry)));
  incoming.inverters.forEach((entry) => inverterMap.set(entry.id, inverterProfileSchema.parse(entry)));
  return equipmentLibrarySchema.parse({
    ...base,
    revision: base.revision + 1,
    modules: [...moduleMap.values()],
    inverters: [...inverterMap.values()],
  });
}

/** Promote one quarantined official-source candidate after human review. */
export function approveEquipmentCandidate(
  library: EquipmentLibrary,
  equipmentId: string
): EquipmentLibrary {
  const source = library.sources.find((entry) => entry.equipmentId === equipmentId);
  if (!source?.candidate) throw new Error("No review candidate is available for this equipment.");
  const candidate = source.candidate;
  const modules = [...library.modules];
  const inverters = [...library.inverters];
  if (candidate.kind === "module") {
    const index = modules.findIndex((entry) => entry.id === equipmentId);
    if (index < 0) throw new Error("Module profile not found.");
    const profile = pvModuleProfileSchema.parse({
      ...candidate.profile,
      id: equipmentId,
      verification: "verified",
    });
    modules[index] = profile;
  } else {
    const index = inverters.findIndex((entry) => entry.id === equipmentId);
    if (index < 0) throw new Error("Inverter profile not found.");
    const inputLimits = candidate.profile && "mpptInputs" in candidate.profile ? candidate.profile.mpptInputs : undefined;
    if (inputLimits?.some((input) => input.strings > 1 && input.maxInputCurrentPerStringA == null)) {
      throw new Error("Confirm each string connector current limit before approving a multi-string inverter.");
    }
    const profile = inverterProfileSchema.parse({
      ...candidate.profile,
      id: equipmentId,
      verification: "verified",
    });
    inverters[index] = profile;
  }
  return equipmentLibrarySchema.parse({
    ...library,
    revision: library.revision + 1,
    modules,
    inverters,
    sources: library.sources.map((entry) =>
      entry.equipmentId === equipmentId
        ? {
            ...entry,
            status: "current" as const,
            message: `Revision approved with ${candidate.changedFields.length} reviewed engineering field(s).`,
            candidate: undefined,
          }
        : entry
    ),
  });
}
