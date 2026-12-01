import { buildEmiTable, type DeckBomItem } from "@/lib/proposal-deck-helpers";
import type { EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";
import { epGoldenCopy } from "@/lib/executive-premium-editorial/ep-golden-i18n";
import type { EditorialBomRow, EditorialWarrantyModel } from "@/lib/executive-premium-editorial/types";
import type { ProposalLang } from "@/lib/proposal-i18n";
import type { PremiumProposalPptInput, ProposalDeckSummary } from "@/lib/proposal-ppt";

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

const equipmentLabel = (profile: EquipmentEngineeringSnapshot["module"] | EquipmentEngineeringSnapshot["inverter"], selected?: string | null) =>
  selected && profile.verification === "verified" ? `${profile.manufacturer} ${profile.model}` : profile.manufacturer;

export function buildGoldenBom(
  input: PremiumProposalPptInput,
  items: DeckBomItem[],
  equipment: EquipmentEngineeringSnapshot,
  lang: ProposalLang
): EditorialBomRow[] {
  const hi = lang === "hi";
  const pending = hi ? "अंतिम कोटेशन में पुष्टि" : "Confirm in final quote";
  const lines = input.pricingLineItems ?? [];
  const overrides = new Map(input.bomOverrides?.map((row) => [row.slot, row]));
  const selection = input.residentialConfig?.equipmentSelection;
  const protection = input.residentialConfig?.protectionBrands;
  const combinedMake = lines.find((line) => line.kind === "acdb_dcdb")?.brand?.trim();
  const specs: Record<number, string> = {
    3: hi ? "माउंटिंग और एंकरिंग साइट डिजाइन के अनुसार" : "Mounting and anchoring per site design",
    4: hi ? "केबल का आकार रूट और लोड के अनुसार" : "Cable sizes and quantities per approved route and load",
    5: hi ? "AC और DC सुरक्षा पैनल" : "AC and DC distribution protection",
    6: hi ? "नेट मीटरिंग और सर्विस का दायरा लिखित कोटेशन के अनुसार" : "Net-metering and service scope per written quote",
  };
  const base = items.map((item): EditorialBomRow => {
    const override = overrides.get(item.slot);
    const row = {
      name: item.title.replace(/^Solar /, ""),
      brand: item.brand,
      spec: override?.spec?.trim() || specs[item.slot] || pending,
      warranty: override?.warranty?.trim() || pending,
      description: "",
      technical_points: [],
    };
    if (item.slot === 1) return {
      ...row, brand: equipmentLabel(equipment.module, selection?.moduleCatalogId || selection?.moduleModel),
      spec: `${equipment.moduleCount} × ${equipment.module.watt} Wp · ${equipment.actualDcKw} kWp DC`,
    };
    if (item.slot === 2) return {
      ...row, brand: equipmentLabel(equipment.inverter, selection?.inverterCatalogId || selection?.inverterModel),
      spec: `${equipment.inverter.ratedAcKw} kW AC · ${equipment.inverter.phase === "three_phase" ? (hi ? "तीन फेज़" : "Three phase") : (hi ? "सिंगल फेज़" : "Single phase")}`,
    };
    if (item.slot === 5) return {
      ...row, brand: `ACDB: ${protection?.acdb?.trim() || combinedMake || pending} · DCDB: ${protection?.dcdb?.trim() || combinedMake || pending}`,
    };
    return row;
  });

  const protectionRows = [
    {
      name: hi ? "लाइटनिंग अरेस्टर" : "Lightning arrester",
      matches: (line: (typeof lines)[number]) => line.catalog_category === "lightning_arrester" ||
        /\blightning\s+(?:protection|arrest[eo]r|rod)\b|^la$/i.test(line.label.trim()),
    },
    {
      name: hi ? "सुरक्षा अर्थिंग" : "Protective earthing",
      matches: (line: (typeof lines)[number]) => line.kind === "earthing" || line.catalog_category === "earthing" ||
        /\b(?:earthing|grounding)\b/i.test(line.label),
    },
  ];
  for (const category of protectionRows) {
    const selected = lines.filter((line) => line.quantity > 0 &&
      protectionRows.find((entry) => entry.matches(line)) === category);
    if (!selected.length) {
      base.push({ name: category.name, brand: "—", spec: pending, warranty: "—", description: "", technical_points: [] });
    } else {
      selected.forEach((line, index) => base.push({
        name: selected.length > 1 ? `${category.name} ${index + 1}` : category.name,
        brand: line.brand?.trim() || pending,
        spec: [`${line.quantity} ${line.unit?.trim() || (hi ? "इकाई" : "units")}`, line.notes?.trim()].filter(Boolean).join(" · "),
        warranty: pending,
        description: "",
        technical_points: [],
      }));
    }
  }
  return base;
}

export function buildGoldenWarranty(
  input: PremiumProposalPptInput,
  summary: ProposalDeckSummary,
  equipment: EquipmentEngineeringSnapshot,
  lang: ProposalLang
): EditorialWarrantyModel {
  const hi = lang === "hi";
  const pending = hi ? "पुष्टि बाकी" : "Pending";
  const overrides = new Map(input.bomOverrides?.map((row) => [row.slot, row]));
  const selection = input.residentialConfig?.equipmentSelection;
  const oem = hi ? "निर्माता" : "Manufacturer";
  const installer = hi ? "इंस्टॉलर" : "Installer";
  const amc = summary.amcSelectedYears;
  return {
    intro: `${equipmentLabel(equipment.module, selection?.moduleCatalogId || selection?.moduleModel)} · ${equipmentLabel(equipment.inverter, selection?.inverterCatalogId || selection?.inverterModel)}`,
    highlights: [],
    rows: [
      { item: hi ? "मॉड्यूल उत्पाद" : "Module product", duration: overrides.get(1)?.warranty?.trim() || pending, by: oem, coverage: hi ? "मॉडल की लिखित उत्पाद वारंटी" : "Written product warranty for the selected model" },
      { item: hi ? "मॉड्यूल प्रदर्शन" : "Module performance", duration: pending, by: oem, coverage: hi ? "मॉडल की लिखित आउटपुट गारंटी" : "Output guarantee per the model’s written performance schedule" },
      { item: hi ? "इन्वर्टर" : "Inverter", duration: overrides.get(2)?.warranty?.trim() || pending, by: oem, coverage: hi ? "मॉडल की लिखित वारंटी" : "Written warranty for the selected inverter" },
      { item: hi ? "स्ट्रक्चर और स्थापना" : "Mounting & workmanship", duration: overrides.get(3)?.warranty?.trim() || pending, by: installer, coverage: hi ? "लिखित कार्यदायरा और कवरेज" : "Coverage per written installation scope" },
      { item: "AMC", duration: amc && amc > 0 ? `${amc} ${hi ? "वर्ष" : "yr"}` : pending, by: installer, coverage: hi ? "लिखित मेंटेनेंस दायरा" : "Maintenance services per written scope" },
    ],
  };
}
