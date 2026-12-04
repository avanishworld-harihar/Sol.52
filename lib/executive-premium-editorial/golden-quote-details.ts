import { buildEmiTable } from "@/lib/proposal-deck-helpers";
import { defaultCatalogCategoryForLineKind } from "@/lib/epc-component-catalog";
import type { EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";
import { isGoldenModelSelected } from "@/lib/executive-premium-editorial/build-engineering-model";
import { epGoldenCopy } from "@/lib/executive-premium-editorial/ep-golden-i18n";
import type { EditorialBomRow, EditorialWarrantyModel } from "@/lib/executive-premium-editorial/types";
import type { ProposalLang } from "@/lib/proposal-i18n";
import type { PremiumProposalPptInput, ProposalDeckSummary } from "@/lib/proposal-ppt";
import { defaultLabelForKind } from "@/lib/proposal-pricing-lines";
import { wireBrandsLabel } from "@/lib/residential-deck-helpers";

export function buildGoldenFinance(input: PremiumProposalPptInput, gross: number, lang: ProposalLang) {
  const settings = input.residentialConfig?.financing;
  if (settings?.enabled === false || !(gross > 0)) return;
  const rate = settings?.interestRatePct ?? input.financeOption?.interestRatePct;
  if (rate == null || !Number.isFinite(rate) || rate < 0) return;
  const terms = settings?.tenuresYears ?? input.financeOption?.tenuresYears ?? [3, 5, 7];
  const selected = settings?.selectedTenureYears ?? input.financeOption?.selectedTenureYears;
  const tenures = [...new Set(selected ? [...terms, selected] : terms)]
    .filter((years) => Number.isInteger(years) && years >= 1 && years <= 20)
    .sort((a, b) => a - b);
  if (!tenures.length) return;
  const copy = epGoldenCopy(lang);
  return {
    rate,
    principal: gross,
    rows: buildEmiTable(gross, rate, tenures).map((loan) => ({
      tenure_label: copy.economics.yearLoan(loan.tenureYears),
      interest_paid_inr: loan.totalInterest,
      monthly_emi_inr: loan.monthlyEmi,
      total_repayment_inr: loan.totalPayable,
    })),
  };
}

function equipmentLabel(
  profile: EquipmentEngineeringSnapshot["module"] | EquipmentEngineeringSnapshot["inverter"],
  catalogId?: string | null,
  model?: string | null
) {
  return isGoldenModelSelected(profile, catalogId, model) ? `${profile.manufacturer} ${profile.model}` : profile.manufacturer;
}

type BomLine = NonNullable<PremiumProposalPptInput["pricingLineItems"]>[number];

function goldenWarrantyTerms(lang: ProposalLang) {
  const hi = lang === "hi";
  return {
    modulePerformance: hi ? "30 वर्ष" : "30 years",
    inverter: hi ? "10 वर्ष" : "10 years",
    distributionBoard: hi ? "5 वर्ष" : "5 years",
    wiring: hi ? "आजीवन (वायरिंग)" : "Lifetime (wiring)",
  };
}

function hasQuotedDetails(line: BomLine) {
  return line.quantity > 0 && (
    line.unit_rate_inr > 0 || line.quantity !== 1 || Boolean(line.brand?.trim() || line.notes?.trim()) ||
    line.label.trim() !== defaultLabelForKind(line.kind) ||
    (Boolean(line.catalog_category) && line.catalog_category !== defaultCatalogCategoryForLineKind(line.kind))
  );
}

export function buildGoldenBom(
  input: PremiumProposalPptInput,
  equipment: EquipmentEngineeringSnapshot,
  lang: ProposalLang
): EditorialBomRow[] {
  const t = (en: string, hi: string) => lang === "hi" ? hi : en;
  const pending = t("Confirm in final quote", "अंतिम कोटेशन में पुष्टि");
  const warranty = goldenWarrantyTerms(lang);
  const lines = (input.pricingLineItems ?? []).filter(hasQuotedDetails);
  const overrides = new Map(input.bomOverrides?.map((row) => [row.slot, row]));
  const config = input.residentialConfig;
  const selection = config?.equipmentSelection;
  const protection = config?.protectionBrands;
  const pvModule = equipment.module;
  const inverter = equipment.inverter;
  const phase = inverter.phase === "three_phase" ? t("Three-phase", "तीन फेज़") : t("Single-phase", "सिंगल फेज़");
  const panelCatalog = pvModule.verification === "verified";
  const inverterCatalog = inverter.verification === "verified";
  const basis = (catalog: boolean, selected: boolean) => selected ? "" : catalog
    ? t("Catalog reference. Confirm the quoted model.", "कैटलॉग का संदर्भ। कोटेशन में मॉडल की पुष्टि करें।")
    : t("Exact model and ratings to be confirmed.", "सटीक मॉडल और रेटिंग की पुष्टि बाकी है।");
  const requestedQty = (line?: BomLine) => line && `${line.quantity} ${line.unit?.trim() || t("units", "इकाई")}`;
  const consumed = new Set<BomLine>();
  const row = (entry: {
    slot?: number; group: NonNullable<EditorialBomRow["group"]>; name: string; spec: string;
    brand?: string; quantity?: string; warranty?: string; description: string; points?: string[]; line?: BomLine;
  }): EditorialBomRow => {
    const override = entry.slot == null ? undefined : overrides.get(entry.slot);
    if (entry.line) consumed.add(entry.line);
    return {
      group: entry.group,
      name: override?.title?.trim() || entry.name,
      brand: (entry.slot === 1 && panelCatalog) || (entry.slot === 2 && inverterCatalog)
        ? entry.brand || pending
        : override?.brand?.trim() || entry.brand || entry.line?.brand?.trim() || pending,
      quantity: entry.quantity ?? requestedQty(entry.line),
      spec: entry.spec,
      warranty: entry.warranty ?? (override?.warranty?.trim() || pending),
      description: entry.description,
      technical_points: [...new Set([
        ...(entry.points ?? []),
        override?.spec?.trim(),
        entry.line?.notes?.trim(),
      ].filter((point): point is string => Boolean(point)))],
    };
  };

  const moduleSelected = isGoldenModelSelected(pvModule, selection?.moduleCatalogId, selection?.moduleModel);
  const inverterSelected = isGoldenModelSelected(inverter, selection?.inverterCatalogId, selection?.inverterModel);
  const modulePoints = panelCatalog ? [
    [pvModule.technology, pvModule.cells, pvModule.efficiencyPct != null && `${pvModule.efficiencyPct}% ${t("module efficiency", "मॉड्यूल दक्षता")}`].filter(Boolean).join(" · "),
    pvModule.widthMm && pvModule.heightMm ? `${pvModule.widthMm} × ${pvModule.heightMm} mm` : "",
    `Voc ${pvModule.vocV} V · Vmp ${pvModule.vmpV} V · Isc ${pvModule.iscA} A · Imp ${pvModule.impA} A`,
  ] : [config?.solar.technology?.trim() || config?.pricing?.panelTechnology?.trim() || ""];
  const track = config?.solar.panelTrack === "non_dcr" ? "Non-DCR" : config?.solar.panelTrack === "dcr" ? "DCR" : "";
  const inverterPoints = inverterCatalog ? [
    `${inverter.mpptCount} MPPT · ${inverter.mpptMinV}–${inverter.mpptMaxV} V ${t("operating range", "ऑपरेटिंग रेंज")}`,
    `${t("Start voltage", "स्टार्ट वोल्टेज")} ${inverter.startupVoltageV} V · ${t("Max. DC", "अधिकतम DC")} ${inverter.maxDcVoltageV} V`,
    inverter.maxPvPowerKw == null ? "" : `${t("Max. PV input", "अधिकतम PV इनपुट")} ${inverter.maxPvPowerKw} kWp`,
  ] : [];

  const find = (kind: BomLine["kind"], category: BomLine["catalog_category"]) =>
    lines.find((line) => line.kind === kind || line.catalog_category === category);
  const cable = input.residentialTechnicalSpecs?.layout;
  const structure = find("structure", "structure");
  const cabling = find("cabling", "cables");
  const netMeter = find("net_metering", "net_meter");
  const acdb = lines.find((line) => (line.catalog_category === "acdb" || /\bacdb\b/i.test(line.label)) && !/\bdcdb\b/i.test(line.label));
  const dcdb = lines.find((line) => line.catalog_category === "dcdb" || /\bdcdb\b/i.test(line.label) && !/\bacdb\b/i.test(line.label));
  const combined = lines.find((line) => line.kind === "acdb_dcdb" && line !== acdb && line !== dcdb);
  if (combined) consumed.add(combined);
  const safetyMake = (side: "acdb" | "dcdb", line?: BomLine) => {
    const shared = combined?.brand?.trim() || overrides.get(5)?.brand?.trim();
    const named = shared?.match(new RegExp(`\\b${side}\\s*[:=]\\s*(.+?)(?=\\s*(?:[·,;|/]|\\s)\\s*(?:ACDB|DCDB)\\s*[:=]|$)`, "i"))?.[1]?.trim();
    const common = shared && !/\b(?:acdb|dcdb)\s*[:=]/i.test(shared) ? shared : "";
    return protection?.[side]?.trim() || line?.brand?.trim() || named || common;
  };

  const result: EditorialBomRow[] = [
    row({
      slot: 1, group: "equipment", name: t("Solar PV modules", "सोलर PV मॉड्यूल"),
      brand: panelCatalog ? `${pvModule.manufacturer} ${pvModule.model}` : pvModule.manufacturer,
      quantity: `${equipment.moduleCount} ${t("modules", "मॉड्यूल")}`,
      spec: [`${pvModule.watt} Wp / ${t("module", "मॉड्यूल")}`, `${equipment.actualDcKw} kWp DC`, track].filter(Boolean).join(" · "),
      warranty: `${warranty.modulePerformance} (${t("performance", "प्रदर्शन")})`,
      points: modulePoints,
      description: basis(panelCatalog, moduleSelected),
    }),
    row({
      slot: 2, group: "equipment", name: t("String inverter", "स्ट्रिंग इन्वर्टर"),
      brand: inverterCatalog ? `${inverter.manufacturer} ${inverter.model}` : inverter.manufacturer,
      quantity: t("1 inverter", "1 इन्वर्टर"),
      spec: `${inverter.ratedAcKw} kW AC · ${phase}`,
      warranty: warranty.inverter,
      points: inverterPoints,
      description: basis(inverterCatalog, inverterSelected),
    }),
    row({
      slot: 3, group: "equipment", name: t("Module mounting structure", "मॉड्यूल माउंटिंग स्ट्रक्चर"),
      spec: t("Mounting frame, fasteners and roof anchoring", "माउंटिंग फ्रेम, फास्टनर और छत पर एंकरिंग"),
      line: structure,
      description: t("Material, roof fixing and structural loads are confirmed for the site.", "सामग्री, छत पर फिक्सिंग और स्ट्रक्चरल लोड साइट के अनुसार तय होंगे।"),
    }),
    row({
      slot: 4, group: "equipment", name: t("AC & DC cables and connectors", "AC और DC केबल व कनेक्टर"),
      spec: t("Array-to-inverter DC wiring and inverter-to-board AC wiring", "ऐरे से इन्वर्टर तक DC और इन्वर्टर से बोर्ड तक AC वायरिंग"),
      line: cabling,
      warranty: warranty.wiring,
      brand: cabling?.brand?.trim() || (config?.pricing ? wireBrandsLabel(config.pricing, "") : undefined),
      points: [
        cable?.cableDcSqMm != null ? `DC · ${cable.cableDcSqMm} mm²` : "",
        cable?.dcRunLengthM != null ? `DC · ${cable.dcRunLengthM} m` : "",
        cable?.acRunLengthM != null ? `AC · ${cable.acRunLengthM} m` : "",
      ],
      description: t("Cable size and length depend on the route, current and voltage-drop check.", "केबल का साइज़ और लंबाई रूट, करंट और वोल्टेज ड्रॉप की जाँच पर निर्भर हैं।"),
    }),
    ...(["acdb", "dcdb"] as const).map((side) => row({
      group: "balance", name: side === "acdb" ? t("ACDB · AC protection", "ACDB · AC सुरक्षा") : t("DCDB · DC protection", "DCDB · DC सुरक्षा"),
      brand: safetyMake(side, side === "acdb" ? acdb : dcdb),
      line: side === "acdb" ? acdb : dcdb,
      warranty: warranty.distributionBoard,
      spec: side === "acdb" ? t("Protection on the inverter’s grid side", "इन्वर्टर के ग्रिड की ओर सुरक्षा") : t("Protection on the solar string side", "सोलर स्ट्रिंग की ओर सुरक्षा"),
      points: [
        overrides.get(5)?.spec?.trim() || "",
        combined?.notes?.trim() || "",
        side === "acdb" && combined ? `${t("Combined ACDB/DCDB quantity", "ACDB/DCDB की कुल मात्रा")} · ${requestedQty(combined)}` : "",
      ],
      description: side === "acdb"
        ? t("Switchgear and ratings follow the connection phase and final AC design.", "स्विचगियर और रेटिंग कनेक्शन फेज़ और अंतिम AC डिजाइन के अनुसार होंगे।")
        : t("Protection ratings follow the proposed string voltage and current.", "सुरक्षा रेटिंग स्ट्रिंग के वोल्टेज और करंट के अनुसार तय होगी।"),
    })),
  ];
  const protectionRows = [
    {
      name: t("Protective earthing", "सुरक्षा अर्थिंग"),
      spec: t("Earth electrodes and bonding for exposed metalwork", "अर्थ इलेक्ट्रोड और खुले धातु भागों की बॉन्डिंग"),
      description: t("Confirm electrode size, quantity and the earthing test at handover.", "अर्थ इलेक्ट्रोड का माप, मात्रा और हैंडओवर पर अर्थिंग टेस्ट की पुष्टि करें।"),
      matches: (line: BomLine) => line.kind === "earthing" || line.catalog_category === "earthing" || /\b(?:earthing|grounding)\b/i.test(line.label),
    },
    {
      name: t("Lightning arrester", "लाइटनिंग अरेस्टर"),
      spec: t("Lightning protection provision", "बिजली गिरने से सुरक्षा का प्रावधान"),
      description: t("Confirm the type, location and connection according to the site design and quote.", "प्रकार, जगह और कनेक्शन साइट डिजाइन और कोटेशन के अनुसार तय होंगे।"),
      matches: (line: BomLine) => line.catalog_category === "lightning_arrester" || /\blightning\s+(?:protection|arrest[eo]r|rod)\b|^la$/i.test(line.label.trim()),
    },
  ];
  for (const protectionRow of protectionRows) {
    const matching = lines.filter((line) => !consumed.has(line) && protectionRow.matches(line));
    result.push(...(matching.length ? matching : [undefined]).map((line, index) => row({
      ...protectionRow, group: "balance", line,
      name: matching.length > 1 ? `${protectionRow.name} ${index + 1}` : protectionRow.name,
    })));
  }
  result.push(row({
    slot: 6, group: "balance", name: t("Net metering & service", "नेट मीटरिंग और सर्विस"),
    spec: t("Grid connection and handover support per quote", "कोटेशन के अनुसार ग्रिड कनेक्शन व हैंडओवर सहायता"),
    line: netMeter,
    brand: netMeter?.brand?.trim() || input.installerName?.trim(),
    description: t("Metering is subject to DISCOM approval. Service and maintenance follow the written scope.", "मीटरिंग DISCOM की मंज़ूरी पर निर्भर है। सर्विस और रखरखाव का दायरा लिखित कोटेशन के अनुसार होगा।"),
  }));
  const includedExtras = new Set<BomLine["kind"]>(["structure", "cabling", "acdb_dcdb", "electricals", "battery", "custom", "net_metering"]);
  for (const line of lines) {
    if (consumed.has(line) || !includedExtras.has(line.kind)) continue;
    result.push(row({
      group: "additional", name: line.label, spec: line.notes?.trim() || t("As listed in the quotation", "लिखित कोटेशन के अनुसार"),
      description: "", brand: line.brand?.trim(), quantity: requestedQty(line),
    }));
  }
  return result;
}

export function buildGoldenWarranty(
  input: PremiumProposalPptInput,
  summary: ProposalDeckSummary,
  equipment: EquipmentEngineeringSnapshot,
  lang: ProposalLang
): EditorialWarrantyModel {
  const hi = lang === "hi";
  const pending = hi ? "पुष्टि बाकी" : "Pending";
  const warranty = goldenWarrantyTerms(lang);
  const overrides = new Map(input.bomOverrides?.map((row) => [row.slot, row]));
  const selection = input.residentialConfig?.equipmentSelection;
  const oem = hi ? "निर्माता" : "Manufacturer";
  const installer = hi ? "इंस्टॉलर" : "Installer";
  const amc = summary.amcSelectedYears;
  return {
    intro: `${equipmentLabel(equipment.module, selection?.moduleCatalogId, selection?.moduleModel)} · ${equipmentLabel(equipment.inverter, selection?.inverterCatalogId, selection?.inverterModel)}`,
    highlights: [],
    rows: [
      { item: hi ? "मॉड्यूल उत्पाद" : "Module product", duration: overrides.get(1)?.warranty?.trim() || pending, by: oem, coverage: hi ? "मॉडल की लिखित उत्पाद वारंटी" : "Written product warranty for the selected model" },
      { item: hi ? "मॉड्यूल प्रदर्शन" : "Module performance", duration: warranty.modulePerformance, by: oem, coverage: hi ? "मॉडल की लिखित आउटपुट गारंटी" : "Output guarantee per the model’s written performance schedule" },
      { item: hi ? "इन्वर्टर" : "Inverter", duration: warranty.inverter, by: oem, coverage: hi ? "मॉडल की लिखित वारंटी" : "Written warranty for the selected inverter" },
      { item: hi ? "स्ट्रक्चर और स्थापना" : "Mounting & workmanship", duration: overrides.get(3)?.warranty?.trim() || pending, by: installer, coverage: hi ? "लिखित कार्यदायरा और कवरेज" : "Coverage per written installation scope" },
      { item: "AMC", duration: amc && amc > 0 ? `${amc} ${hi ? "वर्ष" : "yr"}` : pending, by: installer, coverage: hi ? "लिखित मेंटेनेंस दायरा" : "Maintenance services per written scope" },
    ],
  };
}
