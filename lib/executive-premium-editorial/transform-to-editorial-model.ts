/**
 * Editorial model for Golden (`residential_executive`) and read-only reuse by Ember/Horizon blocks.
 * Do not change for other presets — see `lib/golden-proposal-lock.ts`.
 */
import { MONTH_KEYS, normalizeBillMonthToKey, type PremiumProposalPptInput, type ProposalDeckSummary } from "@/lib/proposal-ppt";
import type { ProposalLang } from "@/lib/proposal-i18n";
import { resolveInstallerNameForProposal } from "@/lib/proposal-branding-settings";
import { enrichBomTechnicalRows } from "@/lib/proposal-bom-technical-detail";
import { buildEditorialTermsModel } from "@/lib/executive-premium-editorial/build-terms-model";
import {
  buildEditorialEngineeringModel,
  buildEditorialWarrantyModel,
} from "@/lib/executive-premium-editorial/build-engineering-model";
import { epGoldenCopy } from "@/lib/executive-premium-editorial/ep-golden-i18n";
import {
  buildEditorialGenerationMonths,
  editorialEffectiveSavingPerUnit,
} from "@/lib/executive-premium-editorial/build-generation-forecast";
import { fmtCompactK } from "@/lib/executive-premium-editorial/format";
import type { ExecutivePremiumEditorialModel } from "@/lib/executive-premium-editorial/types";
import { buildGoldenBom, buildGoldenFinance, buildGoldenWarranty } from "@/lib/executive-premium-editorial/golden-quote-details";
import type { EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";

const SUMMER_INDICES = new Set([3, 4, 5, 6]);
const PAYMENT_PCTS = ["40%", "30%", "15%", "15%"] as const;

function locationLine(pptInput: PremiumProposalPptInput): string {
  const city = (pptInput.location ?? "").trim().split(",")[0]?.trim();
  const state = (pptInput.state ?? "").trim();
  if (city && state) return `${city}, ${state}`;
  return city || state || "—";
}

function normalizeWarranty(w: string): string {
  return w.replace(/\byr\b/gi, "Year").replace(/\byears?\b/gi, "Year").trim();
}

function bomLineNote(title: string, brand: string): string {
  const make = brand.trim();
  if (!make) return "";
  const key = title.toLowerCase();
  if (key.includes("panel")) return `Panel make: ${make}.`;
  if (key.includes("inverter")) return `Inverter make: ${make}.`;
  if (key.includes("mount") || key.includes("structure")) return `Structure make: ${make}.`;
  if (key.includes("cabl")) return `Cable make: ${make}.`;
  if (key.includes("protect") || key.includes("safety")) return `Protection make: ${make}.`;
  if (key.includes("net meter") || key.includes("amc")) return `Handled by: ${make}.`;
  return `Make: ${make}.`;
}

export function transformToEditorialModel(
  pptInput: PremiumProposalPptInput,
  summary: ProposalDeckSummary,
  lang: ProposalLang = "en",
  golden?: { equipment: EquipmentEngineeringSnapshot; monthlySolarWeights?: number[] }
): ExecutivePremiumEditorialModel {
  const copy = epGoldenCopy(lang);
  const customer =
    (typeof pptInput.customerName === "string" && pptInput.customerName.trim()) ||
    summary.honoredName ||
    "Valued Customer";

  const isoMonth = pptInput.billMonth?.trim().match(/^\d{4}-(0[1-9]|1[0-2])(?:-|$)/);
  const billMonth = isoMonth ? MONTH_KEYS[Number(isoMonth[1]) - 1] : normalizeBillMonthToKey(pptInput.billMonth);
  const billRows = summary.auditRows.map((row, i) => {
    const isSummer = SUMMER_INDICES.has(i);
    const monthKey = MONTH_KEYS[i];
    const audit = golden ? pptInput.monthlyAuditOverrides?.[monthKey] : undefined;
    const isReference = golden != null && monthKey === billMonth;
    const recordedNet = golden
      ? audit?.netPayableInr ?? pptInput.monthlyBillActuals?.[monthKey] ??
        (isReference ? pptInput.currentMonthBillAmountInr : undefined)
      : undefined;
    const recorded = typeof recordedNet === "number" && Number.isFinite(recordedNet);
    const net = recorded ? recordedNet : row.total;
    const energy = audit?.energyInr ?? (isReference ? pptInput.billEnergyChargesInr : undefined) ?? row.energy;
    const fixed = audit?.fixedInr ?? (isReference ? pptInput.billFixedChargeInr : undefined) ?? row.fixed;
    return {
      label: row.label.slice(0, 3),
      units: audit?.units ?? (isReference ? pptInput.referenceBillUnits : undefined) ?? row.units,
      energy_inr: energy,
      fixed_inr: fixed,
      duty_inr: golden
        ? (Math.round(net * 100) - Math.round(energy * 100) - Math.round(fixed * 100)) / 100
        : row.duty + row.fuel + (row.other ?? 0),
      net_inr: net,
      is_summer_peak: isSummer,
      highlight_net: isSummer,
      recorded_net: golden ? recorded : undefined,
    };
  });
  const maxBill = Math.max(1, ...billRows.map((row) => row.net_inr));
  const months = billRows.map((row) => ({ ...row, bar_height_pct: Math.max(4, Math.round(row.net_inr / maxBill * 100)) }));

  const totals = summary.auditTotals;
  const billTotals = golden ? months.reduce((sum, row) => ({
    units: sum.units + row.units,
    energy_inr: sum.energy_inr + row.energy_inr,
    fixed_inr: sum.fixed_inr + row.fixed_inr,
    duty_inr: sum.duty_inr + row.duty_inr,
    net_inr: sum.net_inr + row.net_inr,
  }), { units: 0, energy_inr: 0, fixed_inr: 0, duty_inr: 0, net_inr: 0 }) : {
    units: totals.units, energy_inr: totals.energy, fixed_inr: totals.fixed,
    duty_inr: totals.duty + totals.fuel + (totals.other ?? 0), net_inr: totals.total,
  };
  const summerNet = months.filter((row) => row.is_summer_peak).reduce((sum, row) => sum + row.net_inr, 0);
  const solarSavingsPct =
    summary.yearlyBill > 0
      ? Math.min(100, Math.round((summary.annualSaving / summary.yearlyBill) * 100))
      : 0;

  const installerLabel =
    resolveInstallerNameForProposal({ installerName: pptInput.installerName }) || summary.installer.trim();
  const bom_rows = golden ? buildGoldenBom(pptInput, summary.bom, golden.equipment, lang) : enrichBomTechnicalRows(summary.bom, summary, { pptInput }).map((item) => ({
    name: item.title.replace(/^Solar /, ""),
    spec: item.spec.replace(/\s*×\s*/g, " × ").replace(/\s*x\s*/gi, " × "),
    brand: item.brand,
    warranty: normalizeWarranty(item.warranty),
    description: bomLineNote(item.title, item.brand),
    technical_points: item.technicalPoints,
  }));

  const financing = golden ? buildGoldenFinance(pptInput, summary.grossSystemCost, lang) : undefined;
  const emi_rows = golden ? financing?.rows ?? [] : summary.emi.slice(0, 3).map((row) => ({
    tenure_label: copy.economics.yearLoan(row.tenureYears),
    interest_paid_inr: row.totalInterest,
    monthly_emi_inr: row.monthlyEmi,
  }));

  const bankFromPpt = pptInput.bankDetails ?? {};
  const bankFromSummary = summary.bankDetails ?? {};
  const pickBank = (a?: string | null, b?: string | null) => a?.trim() || b?.trim() || "";
  const bank = {
    accountName: pickBank(bankFromPpt.accountName, bankFromSummary.accountName),
    accountNumber: pickBank(bankFromPpt.accountNumber, bankFromSummary.accountNumber),
    ifsc: pickBank(bankFromPpt.ifsc, bankFromSummary.ifsc),
    branch: pickBank(bankFromPpt.branch, bankFromSummary.branch),
    upiId: pickBank(bankFromPpt.upiId, bankFromSummary.upiId),
    paymentQrCodeUrl: pickBank(bankFromPpt.paymentQrCodeUrl, bankFromSummary.paymentQrCodeUrl),
  };
  const payments = summary.paymentMilestones.map((m, i) => {
    const label = copy.execution.paymentLabels[i];
    return {
      label: label ? `${i + 1}. ${label}` : `${m.step}. ${m.label}`,
      pct_label: golden ? `${m.pct}%` : PAYMENT_PCTS[i] ?? `${m.pct}%`,
      amount_inr: m.amountInr,
      is_total: i === summary.paymentMilestones.length - 1,
    };
  });

  return {
    brand_display: installerLabel,
    brand_logo_url: pptInput.installerLogoUrl?.trim() || undefined,
    brand_tagline: pptInput.installerTagline?.trim() || undefined,
    customer_name: customer,
    location_line: locationLine(pptInput),
    asset_profile_line: golden
      ? `${golden.equipment.actualDcKw} kWp DC · ${golden.equipment.inverter.ratedAcKw} kW AC`
      : `${summary.systemKw} kW Premium Grid-Architecture`,
    bill: {
      summer_trap_pct: golden && billTotals.net_inr > 0 ? Math.round(summerNet / billTotals.net_inr * 100) : summary.summerPct,
      fixed_charges_display: fmtCompactK(golden ? billTotals.fixed_inr : summary.fixedAnnual),
      solar_savings_pct: solarSavingsPct,
      months,
      totals: billTotals,
    },
    economics: {
      gross_cost_inr: summary.grossSystemCost,
      subsidy_inr: summary.pmSubsidy,
      net_cost_inr: summary.netCost,
      payback_years: Math.round(summary.paybackYears * 10) / 10,
      monthly_savings_inr: Math.round(summary.annualSaving / 12),
      lifetime_profit_inr: summary.lifetime25Profit,
      emi_rows,
      finance: financing ? { rate: financing.rate, principal: financing.principal } : undefined,
    },
    generation: {
      months: buildEditorialGenerationMonths(summary.annualGen, summary.annualSaving, golden?.monthlySolarWeights),
      location_weighted: Boolean(golden?.monthlySolarWeights),
      effective_rate_inr: editorialEffectiveSavingPerUnit(
        summary.annualGen,
        summary.annualSaving
      ),
    },
    impact: {
      co2_tons: summary.environmental.lifetimeCo2TonsSaved,
      trees: summary.environmental.treeEquivalent,
    },
    architecture: { bom_rows },
    engineering: buildEditorialEngineeringModel(pptInput, summary, lang, golden?.equipment),
    warranty: golden
      ? buildGoldenWarranty(pptInput, summary, golden.equipment, lang)
      : buildEditorialWarrantyModel(summary, lang),
    execution: {
      company: bank.accountName || installerLabel || "—",
      account_number: bank.accountNumber || "—",
      ifsc: bank.ifsc || "—",
      upi_id: bank.upiId || "—",
      steps: copy.execution.steps.map((step, i) => ({
        num: String(i + 1),
        title: step.title,
        description: step.description,
      })),
      payments,
    },
    terms: buildEditorialTermsModel(summary, installerLabel, lang, Boolean(golden)),
    closing: {
      customer_name: customer,
      annual_units: summary.annualGen,
      annual_savings_inr: summary.annualSaving,
      lifetime_wealth_inr: summary.lifetime25Profit,
      installer_name: installerLabel,
      contact_line: summary.contact,
      contact_person: pptInput.companyProfile?.contactPerson?.trim() || undefined,
      contact_person_designation:
        pptInput.companyProfile?.contactPersonDesignation?.trim() || undefined,
      address: pptInput.companyProfile?.address?.trim() || undefined,
      gst_number:
        pptInput.companyProfile?.gstNumber?.trim() ||
        summary.companyProfile?.gstNumber?.trim() ||
        undefined,
      brand_tagline: pptInput.installerTagline?.trim() || undefined,
      qr_url: bank.paymentQrCodeUrl || undefined,
    },
  };
}
