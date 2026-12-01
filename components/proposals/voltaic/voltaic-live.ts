/**
 * Voltaic — engineering model.
 *
 * Everything an engineering submittal needs that `ProposalData` does not carry:
 * temperature-corrected string sizing, cable schedule, structural wind case,
 * a line-item bill of materials down to connectors and earthing electrodes, and
 * the commissioning test matrix.
 *
 * All of it is derived from the quoted system (kW, module wattage, brands) plus
 * `residentialTechnicalSpecs`. Nothing here reads Design Studio layouts or SLD
 * assets — those stay a separate product surface.
 */

import { computeResidentialEngineeringMetrics } from "@/lib/proposal-engineering-metrics";
import {
  buildIndicativeInverterProfile,
  buildIndicativeModuleProfile,
  calculateEquipmentEngineering,
  calculateEquipmentRoofSpace,
} from "@/lib/equipment-engineering";
import type { ProposalData } from "@/lib/proposal-data";
import type { PremiumProposalPptInput, ProposalDeckSummary } from "@/lib/proposal-ppt";
import {
  inverterBrandsLabel,
  resolveProposalPanelBrand,
  wireBrandsLabel,
} from "@/lib/residential-deck-helpers";

export type VoltaicLang = "en" | "hi";

/** Central India planning profile. Reconcile rounded monthly bars to the annual estimate. */
export function voltaicMonthlyGenerationUnits(annualUnits: number) {
  const weights = [82, 85, 94, 95, 96, 75, 62, 61, 76, 88, 86, 100];
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const annual = Number.isFinite(annualUnits) ? Math.max(0, Math.round(annualUnits)) : 0;
  let cumulativeWeight = 0;
  let previous = 0;
  return weights.map((weight) => {
    cumulativeWeight += weight;
    const cumulativeUnits = Math.round(annual * cumulativeWeight / totalWeight);
    const units = cumulativeUnits - previous;
    previous = cumulativeUnits;
    return units;
  });
}

// Shared design calculations use these nominal cell temperatures unless a site case is supplied.
export const VOLTAIC_MIN_CELL_TEMP_C = 2;
export const VOLTAIC_MAX_CELL_TEMP_C = 70;

type EquipmentSnapshot = NonNullable<ProposalData["engineering"]["equipment"]>;

export type VoltaicStringDesign = {
  status: EquipmentSnapshot["status"];
  moduleVocV: number;
  moduleVmpV: number;
  moduleIscA: number;
  moduleImpA: number;
  moduleVocTempCoeff: number;
  moduleCells?: string;
  moduleEfficiencyPct?: number;
  inverterMaxDcV: number;
  inverterMpptMinV: number;
  inverterMpptMaxV: number;
  vocColdV: number;
  vmpHotV: number;
  maxModulesPerString: number;
  minModulesPerString: number;
  stringCount: number;
  strings: { mppt: number; modules: number }[];
  stringVocColdV: number;
  stringVmpV: number;
  mpptCount: number;
  headroomPct: number | null;
};

function voltaicDesignFromSharedEquipment(snapshot: EquipmentSnapshot): VoltaicStringDesign {
  const strings = snapshot.status !== "invalid"
    ? (snapshot.mpptAssignments ?? []).flatMap(({ mppt, stringSizes }) =>
        stringSizes.map((modules) => ({ mppt, modules })))
    : [];
  const complete = strings.length > 0 &&
    strings.reduce((count, string) => count + string.modules, 0) === snapshot.moduleCount;
  const shortestString = complete ? Math.min(...strings.map(({ modules }) => modules)) : 0;
  return {
    status: snapshot.status === "verified" && !complete ? "indicative" : snapshot.status,
    moduleVocV: snapshot.module.vocV,
    moduleVmpV: snapshot.module.vmpV,
    moduleIscA: snapshot.module.iscA,
    moduleImpA: snapshot.module.impA,
    moduleVocTempCoeff: snapshot.module.vocTempCoeffPctC,
    moduleCells: snapshot.module.cells,
    moduleEfficiencyPct: snapshot.module.efficiencyPct,
    inverterMaxDcV: snapshot.inverter.maxDcVoltageV,
    inverterMpptMinV: snapshot.inverter.mpptMinV,
    inverterMpptMaxV: snapshot.inverter.mpptMaxV,
    vocColdV: snapshot.moduleVocColdV,
    vmpHotV: snapshot.moduleVmpHotV,
    maxModulesPerString: snapshot.maxModulesPerString,
    minModulesPerString: snapshot.minModulesPerString,
    stringCount: complete ? strings.length : 0,
    strings: complete ? strings : [],
    stringVocColdV: complete ? snapshot.maxStringVocColdV : 0,
    // Using the shortest hot string gives a conservative planning voltage-drop estimate.
    stringVmpV: Math.round(snapshot.moduleVmpHotV * shortestString),
    mpptCount: snapshot.inverter.mpptCount,
    headroomPct: complete
      ? Math.round((1 - snapshot.maxStringVocColdV / snapshot.inverter.maxDcVoltageV) * 100)
      : null,
  };
}
/* ── Cable schedule ──────────────────────────────────────────────────── */

export type VoltaicCableRun = {
  ref: string;
  from: string;
  to: string;
  cores: string;
  sizeSqMm: number;
  lengthM: number;
  currentA: number;
  voltageDropPct: number;
  method: string;
};

const COPPER_RESISTIVITY = 0.0175; // ohm·mm²/m at 20°C

function nominalAcCurrent(kw: number, volts: number, threePhase: boolean) {
  return Math.round(kw * 10000 / (volts * (threePhase ? Math.sqrt(3) : 1) * 0.98)) / 10;
}

function dcVoltageDropPct(
  currentA: number,
  lengthM: number,
  sizeSqMm: number,
  systemV: number
): number {
  if (systemV <= 0 || sizeSqMm <= 0) return 0;
  const drop = (2 * COPPER_RESISTIVITY * lengthM * currentA) / sizeSqMm;
  return Math.round((drop / systemV) * 100 * 100) / 100;
}

function acVoltageDropPct(
  currentA: number,
  lengthM: number,
  sizeSqMm: number,
  systemV: number,
  threePhase: boolean
): number {
  if (systemV <= 0 || sizeSqMm <= 0) return 0;
  const factor = threePhase ? 1.732 : 2;
  const drop = (factor * COPPER_RESISTIVITY * lengthM * currentA) / sizeSqMm;
  return Math.round((drop / systemV) * 100 * 100) / 100;
}

export function voltaicCableSchedule(
  design: VoltaicStringDesign,
  opts: {
    systemKw: number;
    dcRunM: number;
    acRunM: number;
    dcSqMm: number;
    threePhase: boolean;
    acVolts: number;
  }
): VoltaicCableRun[] {
  const { acVolts } = opts;
  const acCurrent = nominalAcCurrent(opts.systemKw, acVolts, opts.threePhase);
  const acSize = acCurrent > 63 ? 25 : acCurrent > 40 ? 16 : acCurrent > 32 ? 10 : acCurrent > 24 ? 6 : 4;

  return [
    {
      ref: "DC-1",
      from: "PV array (string +/−)",
      to: "DCDB",
      cores: `2 × 1C`,
      sizeSqMm: opts.dcSqMm,
      lengthM: opts.dcRunM,
      currentA: design.moduleImpA,
      voltageDropPct: dcVoltageDropPct(
        design.moduleImpA,
        opts.dcRunM,
        opts.dcSqMm,
        design.stringVmpV
      ),
      method: "UV-stable, on tray / conduit",
    },
    {
      ref: "DC-2",
      from: "DCDB",
      to: "Inverter MPPT",
      cores: `2 × 1C / string`,
      sizeSqMm: opts.dcSqMm,
      lengthM: 3,
      currentA: design.moduleImpA,
      voltageDropPct: dcVoltageDropPct(
        design.moduleImpA,
        3,
        opts.dcSqMm,
        design.stringVmpV
      ),
      method: "In conduit, IP65 gland entry",
    },
    {
      ref: "AC-1",
      from: "Inverter",
      to: "ACDB",
      cores: opts.threePhase ? "4C + PE" : "2C + PE",
      sizeSqMm: acSize,
      lengthM: 3,
      currentA: acCurrent,
      voltageDropPct: acVoltageDropPct(acCurrent, 3, acSize, acVolts, opts.threePhase),
      method: "FR / FRLS, in conduit",
    },
    {
      ref: "AC-2",
      from: "ACDB",
      to: "Net meter / main DB",
      cores: opts.threePhase ? "4C + PE" : "2C + PE",
      sizeSqMm: acSize,
      lengthM: opts.acRunM,
      currentA: acCurrent,
      voltageDropPct: acVoltageDropPct(
        acCurrent,
        opts.acRunM,
        acSize,
        acVolts,
        opts.threePhase
      ),
      method: "FR / FRLS, in conduit",
    },
    {
      ref: "E-1",
      from: "Array frame + structure",
      to: "Earth pit A",
      cores: "1C bare / green",
      sizeSqMm: 6,
      lengthM: Math.max(6, Math.round(opts.dcRunM * 0.6)),
      currentA: 0,
      voltageDropPct: 0,
      method: "Continuous bonding, IS 3043",
    },
    {
      ref: "E-2",
      from: "Inverter body + ACDB",
      to: "Earth pit B",
      cores: "1C green",
      sizeSqMm: 6,
      lengthM: 6,
      currentA: 0,
      voltageDropPct: 0,
      method: "Separate pit, IS 3043",
    },
  ];
}

/* ── Structural case ─────────────────────────────────────────────────── */

export type VoltaicStructuralCase = {
  windSpeedKmph: number;
  designWindPressurePa: number;
  moduleAreaM2: number;
  arrayAreaM2: number;
  upliftPerModuleN: number;
  ballastOrAnchorNote: string;
  rowPitchM: number;
  clearanceMm: number;
  tiltDeg: number;
  azimuthLabel: string;
};

export function voltaicStructuralCase(opts: {
  panelCount: number;
  moduleAreaM2: number;
  tiltDeg: number;
  isHi: boolean;
}): VoltaicStructuralCase {
  const windSpeedKmph = 150; // Illustrative load case pending site-specific structural design.
  const windMs = windSpeedKmph / 3.6;
  /* q = 0.6 Vz² (N/m²), IS 875 Part 3 */
  const designWindPressurePa = Math.round(0.6 * windMs * windMs);
  const moduleAreaM2 = opts.moduleAreaM2;
  const arrayAreaM2 = Math.round(opts.panelCount * moduleAreaM2 * 10) / 10;
  /* Net uplift coefficient ~1.2 on a tilted rooftop array. */
  const upliftPerModuleN = Math.round(
    designWindPressurePa * moduleAreaM2 * 1.2 * Math.cos((opts.tiltDeg * Math.PI) / 180)
  );

  return {
    windSpeedKmph,
    designWindPressurePa,
    moduleAreaM2,
    arrayAreaM2,
    upliftPerModuleN,
    ballastOrAnchorNote: opts.isHi
      ? "रासायनिक एंकर के साथ RCC पर बोल्टेड बेस प्लेट"
      : "Bolted base plate on RCC with chemical anchors",
    rowPitchM:
      Math.round(Math.sqrt(moduleAreaM2 / 2.28) * (1.13 * Math.cos((opts.tiltDeg * Math.PI) / 180) + 0.9) * 100) /
      100,
    clearanceMm: 300,
    tiltDeg: opts.tiltDeg,
    azimuthLabel: opts.isHi ? "दक्षिण (180°)" : "South (180°)",
  };
}

/* ── Bill of materials ───────────────────────────────────────────────── */

export type VoltaicBomLine = {
  ref: string;
  item: string;
  make: string;
  spec: string;
  qty: string;
  standard: string;
  warranty: string;
  /** Why this part matters — the detail customers rarely get. */
  note?: string;
};

export type VoltaicBomGroup = {
  code: string;
  title: string;
  lines: VoltaicBomLine[];
};

function brandOf(
  data: ProposalData,
  match: RegExp,
  fallback: string
): { brand: string; spec: string; warranty: string } {
  const row = data.bom.find((b) => match.test(`${b.name} ${b.spec} ${b.brand}`));
  return {
    brand: row?.brand?.trim() || fallback,
    spec: row?.spec?.trim() || "",
    warranty: row?.warranty?.trim() || "—",
  };
}

export type VoltaicEquipmentMakes = {
  panel: string;
  inverter: string;
  wire: string;
  acdb: string;
  dcdb: string;
  spd: string;
};

function parseProtectionMakes(brand: string): { acdb?: string; dcdb?: string } {
  const clean = brand.trim();
  if (!clean) return {};
  const dcdb = clean.match(/\bDCDB\s*[:—-]\s*(.*?)(?=\s*[·|]\s*ACDB\b|$)/i)?.[1]?.trim();
  const acdb = clean.match(/\bACDB\s*[:—-]\s*(.*?)(?=\s*[·|]\s*DCDB\b|$)/i)?.[1]?.trim();
  if (acdb || dcdb) return { acdb, dcdb };
  return { acdb: clean, dcdb: clean };
}

/** Equipment makes from Proposal Builder/BOM snapshot. No fabricated OEM fallback. */
export function resolveVoltaicEquipmentMakes(
  data: ProposalData,
  pptInput?: PremiumProposalPptInput | null
): VoltaicEquipmentMakes {
  const cfg = pptInput?.residentialConfig ?? null;
  const panelBom = brandOf(data, /panel|module/i, "");
  const inverterBom = brandOf(data, /inverter/i, "");
  const cableBom = brandOf(data, /cable|wire|cabling/i, "");
  const safetyBom = brandOf(
    data,
    /acdb|dcdb|distribution box|ac\s*\/\s*dc|protection|safety|switchgear/i,
    ""
  );

  const panel = cfg
    ? resolveProposalPanelBrand(cfg, panelBom.brand || "Tier-1")
    : panelBom.brand || "Tier-1";
  const inverter = cfg
    ? inverterBrandsLabel(cfg.inverterBrandOptions, inverterBom.brand || "Tier-1")
    : inverterBom.brand || "Tier-1";
  const wire = cfg
    ? wireBrandsLabel(cfg.pricing, cableBom.brand || "Polycab")
    : cableBom.brand || "Polycab / Havells";

  const approvedMake = "Final approved make";
  const legacyProtection = parseProtectionMakes(safetyBom.brand);
  const acdb =
    cfg?.protectionBrands?.acdb?.trim() || legacyProtection.acdb || approvedMake;
  const dcdb =
    cfg?.protectionBrands?.dcdb?.trim() || legacyProtection.dcdb || approvedMake;
  return {
    panel,
    inverter,
    wire,
    acdb,
    dcdb,
    spd: "As specified with selected DB assemblies",
  };
}

/**
 * Major equipment, split into real line items rather than rolled-up rows.
 * Every line carries make, spec, quantity with unit, the standard it is bought
 * against, and its warranty term.
 */
export function voltaicMajorBom(
  data: ProposalData,
  design: VoltaicStringDesign,
  opts: {
    panelCount: number;
    panelWatt: number;
    acKw: number;
    acVolts: number;
    threePhase: boolean;
    isHi: boolean;
    equipment: EquipmentSnapshot;
    exactModelsSelected: boolean;
    moduleWarranty?: string;
    inverterWarranty?: string;
    makes?: VoltaicEquipmentMakes;
  }
): VoltaicBomGroup[] {
  const hi = opts.isHi;
  const panel = brandOf(data, /panel|module/i, "Tier-1");
  const inverter = brandOf(data, /inverter/i, "Tier-1");
  const structure = brandOf(data, /structure|mount/i, "HDG GI");
  const panelMake = opts.makes?.panel?.trim() || panel.brand;
  const inverterMake = opts.makes?.inverter?.trim() || inverter.brand;
  const acVolts = `${opts.acVolts} V, ${opts.threePhase ? "3Φ" : "1Φ"}`;
  const warrantyPending = hi ? "OEM वारंटी की पुष्टि बाकी" : "Confirm OEM warranty";
  const moduleSpec = [`${opts.panelWatt} Wp`, opts.equipment.module.technology,
    `${design.moduleVocV} V Voc`, `${design.moduleIscA} A Isc`].filter(Boolean).join(" · ");

  return [
    {
      code: "10",
      title: hi ? "जनरेशन उपकरण" : "Generation equipment",
      lines: [
        {
          ref: "10.1",
          item: hi ? "पीवी मॉड्यूल" : "PV module",
          make: opts.exactModelsSelected ? `${opts.equipment.module.manufacturer} ${opts.equipment.module.model}` : panelMake,
          spec: moduleSpec,
          qty: `${opts.panelCount} ${hi ? "नग" : "nos"}`,
          standard: "IEC 61215 / 61730 · IS 14286 · ALMM",
          warranty: opts.moduleWarranty || warrantyPending,
          note: hi
            ? "हर मॉड्यूल पर फ्लैश-टेस्ट रिपोर्ट; डिस्पैच से पहले सीरियल नंबर दर्ज किए जाते हैं"
            : "Flash-test report per module; serial numbers recorded before dispatch",
        },
        {
          ref: "10.2",
          item: hi ? "स्ट्रिंग इन्वर्टर" : "String inverter",
          make: opts.exactModelsSelected ? `${opts.equipment.inverter.manufacturer} ${opts.equipment.inverter.model}` : inverterMake,
          spec: `${opts.acKw} kW AC · ${design.mpptCount} MPPT · ${acVolts}`,
          qty: `1 ${hi ? "नग" : "no"}`,
          standard: "IEC 62109-1/2 · CEA grid code",
          warranty: opts.inverterWarranty || warrantyPending,
          note: hi
            ? "एंटी-आइलैंडिंग सुरक्षा; DISCOM सिंक्रोनाइज़ेशन के लिए ग्रिड-टाई प्रमाणित"
            : "Anti-islanding protection; grid-tie certified for DISCOM synchronisation",
        },
      ],
    },
    {
      code: "20",
      title: hi ? "माउंटिंग स्ट्रक्चर" : "Mounting structure",
      lines: [
        {
          ref: "20.1",
          item: hi ? "मॉड्यूल माउंटिंग स्ट्रक्चर" : "Module mounting structure",
          make: structure.brand,
          spec: hi
            ? "हॉट-डिप गैल्वनाइज़्ड MS · टेबल लेआउट साइट के अनुसार"
            : "Hot-dip galvanized MS · table layout per site design",
          qty: hi ? "आवश्यकतानुसार" : "As per requirement",
          standard: "IS 875 Part 3 · IS 4759 galvanizing",
          warranty: structure.warranty || (hi ? "10 वर्ष" : "10 yr"),
          note: hi
            ? "साइट के पवन भार और छत की क्षमता की पुष्टि के बाद"
            : "Confirm site wind loads and roof capacity before fabrication",
        },
        {
          ref: "20.2",
          item: hi ? "बेस प्लेट और केमिकल एंकर" : "Base plate & chemical anchor",
          make: "Hilti / Fischer",
          spec: hi ? "एंकर और फास्टनर रूफ डिज़ाइन के अनुसार" : "Anchor and fastener sizes per roof design",
          qty: hi ? "आवश्यकतानुसार" : "As per requirement",
          standard: "ETA approved anchor",
          warranty: hi ? "स्ट्रक्चर के साथ" : "With structure",
          note: hi
            ? "छत की वॉटरप्रूफिंग बनाए रखने के लिए हर पेनिट्रेशन सील किया जाता है"
            : "Every penetration is sealed to keep the roof waterproofing intact",
        },
      ],
    },
  ];
}

/** Balance of system — the parts most quotations hide inside "cabling & accessories". */
export function voltaicBalanceBom(
  design: VoltaicStringDesign,
  cables: VoltaicCableRun[],
  opts: {
    threePhase: boolean;
    panelCount: number;
    isHi: boolean;
    wireMake?: string;
    acdbMake?: string;
    dcdbMake?: string;
    spdMake?: string;
  }
): VoltaicBomGroup[] {
  const hi = opts.isHi;
  const wireMake = opts.wireMake?.trim() || "Polycab / Havells";
  const dcRun = cables.find((c) => c.ref === "DC-1");
  const acRun = cables.find((c) => c.ref === "AC-2");

  return [
    {
      code: "30",
      title: hi ? "केबल और कनेक्टर" : "Cables & connectors",
      lines: [
        {
          ref: "30.1",
          item: hi ? "DC सोलर केबल" : "DC solar cable",
          make: wireMake,
          spec: dcRun ? `${dcRun.sizeSqMm} mm² · ${hi ? "UV स्थिर, XLPE · प्रारंभिक" : "UV-stable XLPE · indicative"}`
            : (hi ? "DC डिज़ाइन की पुष्टि बाकी" : "DC design pending"),
          qty: hi ? "आवश्यकतानुसार" : "As per requirement",
          standard: "TUV 2PfG 1169 / IEC 62930",
          warranty: hi ? "25 वर्ष सेवा जीवन" : "25 yr service life",
          note: hi
            ? "लाल/काला अलग रंग-कोड ताकि सर्विसिंग में पोलैरिटी की गलती न हो"
            : "Red/black colour coding so polarity can never be mistaken during service",
        },
        {
          ref: "30.2",
          item: hi ? "AC केबल" : "AC cable",
          make: wireMake,
          spec: acRun ? `${acRun.sizeSqMm} mm² · ${acRun.cores} · FRLS · ${hi ? "प्रारंभिक" : "indicative"}`
            : (hi ? "AC डिज़ाइन की पुष्टि बाकी" : "AC design pending"),
          qty: hi ? "आवश्यकतानुसार" : "As per requirement",
          standard: "IS 694 · IS 7098",
          warranty: hi ? "25 वर्ष सेवा जीवन" : "25 yr service life",
        },
        {
          ref: "30.3",
          item: hi ? "MC4 कनेक्टर जोड़े" : "MC4 connector pairs",
          make: "Ningbo",
          spec: hi ? "IP68 · 1.5 kV DC · 30 A" : "IP68 · 1.5 kV DC · 30 A",
          qty: hi ? "आवश्यकतानुसार" : "As per requirement",
          standard: "IEC 62852",
          warranty: hi ? "10 वर्ष" : "10 yr",
          note: hi
            ? "ओरिजिनल क्रिम्पिंग टूल से लगाए जाते हैं — ढीला कनेक्टर DC आर्क का सबसे बड़ा कारण है"
            : "Crimped with the OEM tool — a loose connector is the single biggest cause of DC arcing",
        },
        {
          ref: "30.4",
          item: hi ? "केबल टाई, ग्लैंड, कंड्यूट" : "Cable ties, glands & conduit",
          make: "Hensel / Comet",
          spec: hi ? "UV-प्रतिरोधी टाई · IP68 ग्लैंड · 25 mm PVC कंड्यूट" : "UV-resistant ties · IP68 glands · 25 mm PVC conduit",
          qty: hi ? "आवश्यकतानुसार" : "As per requirement",
          standard: "IS 9537",
          warranty: "—",
        },
      ],
    },
    {
      code: "40",
      title: hi ? "सुरक्षा और स्विचगियर" : "Protection & switchgear",
      lines: [
        {
          ref: "40.1",
          item: "DCDB",
          make: opts.dcdbMake?.trim() || (hi ? "अंतिम स्वीकृत ब्रांड" : "Final approved make"),
          spec: design.stringCount > 0
            ? `${design.stringCount} ${hi ? "स्ट्रिंग इनपुट · सुरक्षा रेटिंग अंतिम SLD के अनुसार" : "string input(s) · protection ratings per final SLD"}`
            : (hi ? "स्ट्रिंग और सुरक्षा रेटिंग की पुष्टि बाकी" : "String count and protection ratings pending"),
          qty: `1 ${hi ? "नग" : "no"}`,
          standard: "IEC 61439 · IEC 61643-31",
          warranty: hi ? "5 वर्ष" : "5 yr",
          note: hi
            ? "फ्यूज़, आइसोलेटर और SPD का चयन अंतिम सुरक्षा डिज़ाइन के अनुसार"
            : "Fuse, isolator and SPD selection follows the approved protection design",
        },
        {
          ref: "40.2",
          item: "ACDB",
          make: opts.acdbMake?.trim() || (hi ? "अंतिम स्वीकृत ब्रांड" : "Final approved make"),
          spec: opts.threePhase
            ? `4P MCB + Type II SPD · IP65`
            : `DP MCB + Type II SPD · IP65`,
          qty: `1 ${hi ? "नग" : "no"}`,
          standard: "IEC 61439 · IEC 60898-1",
          warranty: hi ? "5 वर्ष" : "5 yr",
        },
        {
          ref: "40.4",
          item: hi ? "सर्ज प्रोटेक्शन (SPD)" : "Surge protection (SPD)",
          make: opts.spdMake?.trim() || (hi ? "अंतिम स्वीकृत ब्रांड" : "Final approved make"),
          spec: hi ? "समन्वित Type II SPD सेट · DCDB और ACDB में एकीकृत" : "Coordinated Type II SPD set · integrated in DCDB and ACDB",
          qty: `1 ${hi ? "सेट" : "set"}`,
          standard: "IEC 61643",
          warranty: hi ? "5 वर्ष" : "5 yr",
        },
      ],
    },
    {
      code: "50",
      title: hi ? "अर्थिंग और लाइटनिंग" : "Earthing & lightning",
      lines: [
        {
          ref: "50.1",
          item: hi ? "कॉपर-बॉन्डेड अर्थ इलेक्ट्रोड" : "Copper-bonded earth electrode",
          make: "Reputed Indian Make",
          spec: hi ? "17.2 mm × 3 m · बैकफिल कंपाउंड सहित" : "17.2 mm × 3 m · with backfill compound",
          qty: `3 ${hi ? "पिट" : "pits"}`,
          standard: "IS 3043 · IEC 62561",
          warranty: hi ? "10 वर्ष" : "10 yr",
          note: hi
            ? "अलग पिट: (1) ऐरे/DC, (2) इन्वर्टर/AC, (3) लाइटनिंग; बॉन्डिंग कंडक्टर व लग्स सहित; मापी गई प्रतिरोधकता हैंडओवर पर रिपोर्ट होगी"
            : "Dedicated pits for (1) array/DC, (2) inverter/AC and (3) lightning; bonding conductor and lugs included; measured resistance reported at handover",
        },
        {
          ref: "50.2",
          item: hi ? "लाइटनिंग अरेस्टर" : "Lightning arrester",
          make: "Conventional Type",
          spec: hi ? "एयर-टर्मिनेशन सिस्टम · अंतिम जोखिम आकलन के अनुसार" : "Air-termination system · as per final lightning-risk assessment",
          qty: `1 ${hi ? "नग" : "no"}`,
          standard: "IS/IEC 62305",
          warranty: hi ? "10 वर्ष" : "10 yr",
        },
      ],
    },
  ];
}

/* ── Commissioning ───────────────────────────────────────────────────── */

export type VoltaicTest = {
  ref: string;
  test: string;
  method: string;
  acceptance: string;
};

export function voltaicCommissioningTests(isHi: boolean): VoltaicTest[] {
  return [
    {
      ref: "T1",
      test: isHi ? "स्ट्रिंग पोलैरिटी" : "String polarity",
      method: isHi ? "DCDB पर मल्टीमीटर" : "Multimeter at DCDB",
      acceptance: isHi ? "सभी स्ट्रिंग सही पोलैरिटी" : "All strings correct polarity",
    },
    {
      ref: "T2",
      test: isHi ? "ओपन सर्किट वोल्टेज (Voc)" : "Open-circuit voltage (Voc)",
      method: isHi ? "प्रति स्ट्रिंग मापन" : "Measured per string",
      acceptance: isHi ? "स्ट्रिंग लंबाई और मापे गए मॉड्यूल तापमान से तुलना" : "Compare with each string’s expected Voc at measured module temperature",
    },
    {
      ref: "T3",
      test: isHi ? "शॉर्ट सर्किट करंट (Isc)" : "Short-circuit current (Isc)",
      method: isHi ? "स्वीकृत PV टेस्ट उपकरण और दर्ज साइट स्थितियाँ" : "Approved PV test instrument and recorded site conditions",
      acceptance: isHi ? "मापी गई धूप और तापमान के आधार पर तुलना" : "Compare with expected current at measured irradiance and temperature",
    },
    {
      ref: "T4",
      test: isHi ? "इंसुलेशन प्रतिरोध" : "Insulation resistance",
      method: isHi ? "ऐरे–अर्थ · लागू परीक्षण वोल्टेज" : "Array to earth at the applicable test voltage",
      acceptance: isHi ? "लागू परीक्षण प्रक्रिया के अनुसार" : "Per the applicable test procedure and equipment limits",
    },
    {
      ref: "T5",
      test: isHi ? "अर्थ प्रतिरोध" : "Earth resistance",
      method: isHi ? "अर्थ टेस्टर, हर पिट" : "Earth tester, each pit",
      acceptance: isHi ? "स्वीकृत अर्थिंग डिज़ाइन के अनुसार" : "Per the approved earthing design",
    },
    {
      ref: "T6",
      test: isHi ? "अर्थ कंटिन्युटी बॉन्डिंग" : "Earth continuity bonding",
      method: isHi ? "फ्रेम से पिट तक" : "Frame to pit",
      acceptance: isHi ? "लागू बॉन्डिंग जाँच के अनुसार" : "Verify continuity against the applicable test procedure",
    },
    {
      ref: "T7",
      test: isHi ? "इन्वर्टर ग्रिड सिंक" : "Inverter grid sync",
      method: isHi ? "कमीशनिंग रिपोर्ट" : "Commissioning report",
      acceptance: isHi ? "एंटी-आइलैंडिंग सफल" : "Anti-islanding trip verified",
    },
    {
      ref: "T8",
      test: isHi ? "थर्मल जाँच" : "Thermal scan",
      method: isHi ? "जोड़ों की IR जाँच" : "IR check on terminations",
      acceptance: isHi ? "जोड़ों में असामान्य ताप वृद्धि की समीक्षा" : "Investigate abnormal temperature rise at terminations",
    },
  ];
}

/* ── One-call model ──────────────────────────────────────────────────── */

export type VoltaicEngineeringModel = {
  metrics: ReturnType<typeof computeResidentialEngineeringMetrics>;
  design: VoltaicStringDesign;
  equipment: EquipmentSnapshot;
  roofSpace: ReturnType<typeof calculateEquipmentRoofSpace>;
  exactModelsSelected: boolean;
  acKw: number;
  acVolts: number;
  acCurrentA: number;
  cables: VoltaicCableRun[];
  structural: VoltaicStructuralCase;
  tests: VoltaicTest[];
  threePhase: boolean;
  dcRunM: number;
  acRunM: number;
  dcSqMm: number;
  inverterLocation?: string;
  sanctionedLoadKw?: number;
  discom?: string;
  consumerId?: string;
};

export function buildVoltaicEngineering(
  data: ProposalData,
  pptInput: PremiumProposalPptInput | null | undefined,
  summary: ProposalDeckSummary | null | undefined,
  lang: VoltaicLang
): VoltaicEngineeringModel {
  const isHi = lang === "hi";
  const sharedEquipment = data.engineering.equipment;
  const config = pptInput?.residentialConfig;
  const panelWatt =
    sharedEquipment?.module.watt ??
    summary?.panelWatt ??
    pptInput?.residentialConfig?.solar?.watt ??
    540;
  const systemKw = data.meta.systemKw || summary?.systemKw || 0;
  const inverterKw = data.meta.inverterKw ?? summary?.inverterKw ?? systemKw;
  const panelCount =
    sharedEquipment?.moduleCount ??
    summary?.panels ??
    Math.max(1, Math.ceil((systemKw * 1000 * 1.15) / panelWatt));

  const connectionPhase = config?.pricing?.connectionPhase ??
    (/three/i.test(pptInput?.customerProfile?.phase ?? "") ? "three_phase" : undefined);
  const equipment = sharedEquipment ?? calculateEquipmentEngineering({
    targetAcKw: inverterKw,
    moduleCountOverride: panelCount,
    module: buildIndicativeModuleProfile({ manufacturer: config?.solar?.brand, watt: panelWatt }),
    inverter: buildIndicativeInverterProfile({ ratedAcKw: inverterKw, phase: connectionPhase }),
  });
  const acKw = equipment.inverter.ratedAcKw;
  const threePhase = equipment.inverter.phase === "three_phase";
  const acVolts = threePhase ? 415 : 230;
  const selection = config?.equipmentSelection;
  const quotedWatt = summary?.panelWatt ?? config?.solar?.watt;
  const exactModule = (quotedWatt == null || quotedWatt === equipment.module.watt) &&
    (selection?.moduleCatalogId
      ? selection.moduleCatalogId === equipment.module.id
      : Boolean(selection?.moduleModel && selection.moduleModel.trim().toLowerCase() === equipment.module.model.toLowerCase()));
  const exactInverter = selection?.inverterCatalogId
    ? selection.inverterCatalogId === equipment.inverter.id
    : Boolean(selection?.inverterModel && selection.inverterModel.trim().toLowerCase() === equipment.inverter.model.toLowerCase());
  const roofSpace = exactModule && equipment.module.verification === "verified"
    ? calculateEquipmentRoofSpace(equipment.module, equipment.moduleCount, equipment.roofClearanceFactor)
    : null;

  const fallbackSummary = {
    ...summary,
    systemKw,
    inverterKw: acKw,
    panels: equipment.moduleCount,
    panelWatt: equipment.module.watt,
    annualGen: data.closing.annualUnits || summary?.annualGen || 0,
  } as ProposalDeckSummary;

  const metrics = computeResidentialEngineeringMetrics(fallbackSummary, {
    location: pptInput?.location,
    state: pptInput?.state,
    siteLat: pptInput?.residentialTechnicalSpecs?.mounting?.siteLat,
  });

  const design = voltaicDesignFromSharedEquipment(equipment);
  const layout = pptInput?.residentialTechnicalSpecs?.layout;
  const dcRunM = layout?.dcRunLengthM ?? 15;
  const acRunM = layout?.acRunLengthM ?? 8;
  const dcSqMm = layout?.cableDcSqMm ?? 4;

  const tiltDeg =
    pptInput?.residentialTechnicalSpecs?.mounting?.actualTiltDeg ??
    data.engineering.tiltDeg ??
    metrics.tiltDeg;

  return {
    metrics,
    design,
    equipment,
    roofSpace,
    exactModelsSelected: exactModule && exactInverter,
    acKw,
    acVolts,
    acCurrentA: nominalAcCurrent(acKw, acVolts, threePhase),
    cables: exactModule && exactInverter && design.stringCount > 0 ? voltaicCableSchedule(design, {
      systemKw: acKw,
      dcRunM,
      acRunM,
      dcSqMm,
      threePhase,
      acVolts,
    }) : [],
    structural: voltaicStructuralCase({ panelCount: equipment.moduleCount, moduleAreaM2: roofSpace?.moduleAreaM2 ?? 0, tiltDeg, isHi }),
    tests: voltaicCommissioningTests(isHi),
    threePhase,
    dcRunM,
    acRunM,
    dcSqMm,
    inverterLocation: layout?.inverterLocation,
    sanctionedLoadKw: pptInput?.customerProfile?.sanctionedLoadKw,
    discom: pptInput?.discom ?? undefined,
    consumerId: pptInput?.customerProfile?.consumerId,
  };
}
