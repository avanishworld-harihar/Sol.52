import type { PremiumProposalPptInput, ProposalDeckSummary } from "@/lib/proposal-ppt";
import type { ProposalLang } from "@/lib/proposal-i18n";
import {
  computeResidentialEngineeringMetrics,
  RESIDENTIAL_ENGINEERING_STANDARDS,
  RESIDENTIAL_INSTALL_PHASES_EN,
  RESIDENTIAL_INSTALL_PHASES_HI,
} from "@/lib/proposal-engineering-metrics";
import { epGoldenCopy } from "@/lib/executive-premium-editorial/ep-golden-i18n";
import { withResolvedResidentialTechnicalSpecs } from "@/lib/resolve-residential-technical-specs";
import type { EditorialEngineeringModel, EditorialWarrantyModel } from "@/lib/executive-premium-editorial/types";
import { calculateEquipmentRoofSpace, SQ_FT_PER_SQ_M, type EquipmentEngineeringSnapshot } from "@/lib/equipment-engineering";

const M2_PER_PANEL = 2.2;
const MAX_VISUAL_PANELS = 24;

const PANEL_BRAND_ASSETS: Array<{ match: RegExp; src: string }> = [
  { match: /waaree|waree/i, src: "/assets/hardware/waaree-panel.png" },
];

function resolvePanelImageUrl(summary: ProposalDeckSummary): string {
  const panelRow = summary.bom.find((b) => /panel|module|solar/i.test(b.title));
  const hay = `${panelRow?.title ?? ""} ${panelRow?.brand ?? summary.brands?.panel ?? summary.panelBrand ?? ""}`;
  for (const row of PANEL_BRAND_ASSETS) {
    if (row.match.test(hay)) return row.src;
  }
  return "/assets/hardware/panel.png";
}

export function buildEditorialEngineeringModel(
  pptInput: PremiumProposalPptInput,
  summary: ProposalDeckSummary,
  lang: ProposalLang = "en",
  goldenEquipment?: EquipmentEngineeringSnapshot
): EditorialEngineeringModel {
  const resolved = withResolvedResidentialTechnicalSpecs(pptInput);
  const specs = resolved.residentialTechnicalSpecs;
  const metrics = computeResidentialEngineeringMetrics(summary, {
    location: pptInput.location,
    state: pptInput.state,
    siteLat: specs?.mounting?.siteLat,
  });
  const tiltDeg = specs?.mounting?.actualTiltDeg ?? metrics.tiltDeg;
  const equipment = goldenEquipment ?? pptInput.equipmentEngineeringSnapshot;
  const panelCount = Math.max(
    1,
    equipment?.moduleCount ??
      (metrics.panelCount || Math.ceil((metrics.acCapacityKw * 1000) / metrics.panelWatt))
  );
  const moduleAreaM2 = equipment?.moduleAreaM2 || M2_PER_PANEL;
  const roofAreaM2 = equipment?.requiredRoofAreaM2 ?? Math.round(panelCount * moduleAreaM2 * 1.2);
  const roofAreaSqFt = equipment?.requiredRoofAreaSqFt ?? Math.round(roofAreaM2 * SQ_FT_PER_SQ_M);
  const selection = pptInput.residentialConfig?.equipmentSelection;
  const moduleSelected = goldenEquipment != null && isGoldenModelSelected(goldenEquipment.module, selection?.moduleCatalogId, selection?.moduleModel);
  const inverterSelected = goldenEquipment != null && isGoldenModelSelected(goldenEquipment.inverter, selection?.inverterCatalogId, selection?.inverterModel);
  const roofSpace = goldenEquipment
    ? calculateEquipmentRoofSpace(goldenEquipment.module, panelCount, goldenEquipment.roofClearanceFactor)
    : null;
  const mounting = pptInput.residentialTechnicalSpecs?.mounting;
  const layout = pptInput.residentialTechnicalSpecs?.layout;
  const measured = (value: number | undefined, unit: string) =>
    value != null && Number.isFinite(value) ? `${value.toLocaleString("en-IN")} ${unit}` : undefined;
  const location = [pptInput.location, pptInput.state].map((part) => part?.trim()).filter(Boolean);

  return {
    // Compact yield-only rows — capacity/PR/ratio/latitude live in blueprint UI (no duplicate annual gen).
    metrics_rows: [
      { label: "Peak sun hours", value: `${metrics.peakSunHours} hrs/day` },
      {
        label: "Specific yield",
        value: `${metrics.specificYieldKwhPerKwp} kWh/kWp/yr`,
        highlight: true,
      },
      { label: "Load coverage", value: `${metrics.loadCoveragePct}%`, highlight: true },
    ],
    tilt_deg: tiltDeg,
    tilt_note: specs?.mounting?.tiltRationale ?? metrics.tiltRationale,
    city_label: metrics.cityLabel,
    cable_note:
      specs?.layout != null
        ? `DC run ${specs.layout.dcRunLengthM} m · AC run ${specs.layout.acRunLengthM} m · VD ${specs.layout.voltageDropDcPct}%`
        : undefined,
    standards: [...RESIDENTIAL_ENGINEERING_STANDARDS],
    install_phases: (lang === "hi" ? RESIDENTIAL_INSTALL_PHASES_HI : RESIDENTIAL_INSTALL_PHASES_EN).map((p) => ({
      num: p.num,
      title: p.title,
      detail: p.detail,
    })),
    panel_count: panelCount,
    panel_watt: equipment?.module.watt ?? metrics.panelWatt,
    visual_panel_count: Math.min(panelCount, MAX_VISUAL_PANELS),
    panel_image_url: resolvePanelImageUrl(summary),
    azimuth_deg: 180,
    site_lat_label: `~${metrics.siteLat.toFixed(1)}° N (${metrics.cityLabel})`,
    roof_area_m2: goldenEquipment ? roofSpace?.planningAreaM2 ?? 0 : roofAreaM2,
    roof_area_sqft: goldenEquipment ? roofSpace?.planningAreaSqFt ?? 0 : roofAreaSqFt,
    m2_per_panel: goldenEquipment ? roofSpace?.moduleAreaM2 ?? 0 : moduleAreaM2,
    ac_kw: goldenEquipment?.inverter.ratedAcKw ?? metrics.acCapacityKw,
    dc_kwp: goldenEquipment?.actualDcKw ?? metrics.dcCapacityKwp,
    dc_ac_ratio: goldenEquipment?.dcAcRatio ?? metrics.dcAcRatio,
    performance_ratio_pct: metrics.performanceRatioPct,
    peak_sun_hours: metrics.peakSunHours,
    specific_yield: metrics.specificYieldKwhPerKwp,
    load_coverage_pct: metrics.loadCoveragePct,
    golden: goldenEquipment
      ? {
          equipment: goldenEquipment, moduleSelected, inverterSelected, roofSpace,
          site: {
            location: [...new Set(location)].join(", ") || undefined,
            mounting: mounting?.type,
            tilt: measured(mounting?.actualTiltDeg ?? mounting?.recommendedTiltDeg, "°"),
            tiltRecommended: mounting?.actualTiltDeg == null && mounting?.recommendedTiltDeg != null,
            rowSpacing: measured(mounting?.rowSpacingM, "m"),
          },
          cable: {
            dcRun: measured(layout?.dcRunLengthM, "m"),
            acRun: measured(layout?.acRunLengthM, "m"),
            dcSize: measured(layout?.cableDcSqMm, "mm²"),
            dcDrop: measured(layout?.voltageDropDcPct, "%"),
            inverterLocation: layout?.inverterLocation?.trim(),
          },
        }
      : undefined,
  };
}

export function isGoldenModelSelected(
  profile: { id: string; model: string; verification: string },
  catalogId?: string | null,
  model?: string | null
) {
  if (profile.verification !== "verified") return false;
  if (catalogId) return profile.id === catalogId;
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return Boolean(model?.trim() && normalize(profile.model) === normalize(model));
}

export function buildEditorialWarrantyModel(
  summary: ProposalDeckSummary,
  lang: ProposalLang = "en"
): EditorialWarrantyModel {
  const copy = epGoldenCopy(lang);
  const panelBrand = summary.brands?.panel ?? summary.panelBrand ?? "Tier-1";
  const inverterBrand = summary.brands?.inverter ?? "—";
  const amcYears = summary.amcSelectedYears ?? 1;

  return {
    intro: `${summary.systemKw} kW system — ${panelBrand} panels, ${inverterBrand} inverter.`,
    highlights: [
      { icon: "shield", value: "30", unit: copy.warranty.highlights[0].unit, label: copy.warranty.highlights[0].label },
      { icon: "panel", value: "15", unit: copy.warranty.highlights[1].unit, label: copy.warranty.highlights[1].label },
      { icon: "structure", value: "10", unit: copy.warranty.highlights[2].unit, label: copy.warranty.highlights[2].label },
      { icon: "support", value: `${amcYears}`, unit: copy.warranty.highlights[3].unit, label: copy.warranty.highlights[3].label },
    ],
    rows: [
      {
        item: "Solar modules — product",
        duration: "15 years",
        by: "Manufacturer",
        coverage: "Manufacturing defects",
      },
      {
        item: "Solar modules — power output",
        duration: "30 years",
        by: "Manufacturer",
        coverage: "≥80% rated @ year 30",
      },
      {
        item: "String inverter",
        duration: "5–10 years",
        by: "Manufacturer",
        coverage: "Product warranty",
      },
      {
        item: "Mounting structure",
        duration: "10 years",
        by: "EPC",
        coverage: "Corrosion & structural integrity",
      },
      {
        item: "Electrical workmanship",
        duration: "1–2 years",
        by: "Installer",
        coverage: "Installation guarantee",
      },
      {
        item: "Net-metering support",
        duration: `${amcYears} yr AMC`,
        by: "Service desk",
        coverage: "Commissioning & O&M",
      },
    ],
  };
}
