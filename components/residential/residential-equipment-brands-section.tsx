"use client";

import { Button } from "@/components/ui/button";
import { FloatingLabelInput } from "@/components/ui/floating-label-input";
import {
  addCatalogBrand,
  applyActiveBrandToConfig,
  ensureBrandCatalog,
} from "@/lib/residential-brand-catalog";
import { wireBrandDisplayName } from "@/lib/residential-deck-helpers";
import {
  equipmentManufacturerKey,
  isEquipmentDiscontinued,
  type EquipmentLibrary,
} from "@/lib/equipment-library";
import { EngineeringExplainer } from "@/components/proposals/os/engineering-explainer";
import { DEFAULT_DESIGN_CELL_TEMPERATURES, proposalInverterPhase, siteEngineeringInputsSchema, type InverterProfile } from "@/lib/equipment-engineering";
import { calculateProposalEquipmentBasis } from "@/lib/proposal-equipment-snapshot";
import { explainEngineeringInHindi, minimumInverterRequirementsInHindi, recommendCompatibleInverters, recommendSameBrandModelsToCheck } from "@/lib/equipment-guidance";
import { moduleCountForResidential } from "@/lib/residential-solar-engine";
import {
  addInverterPresetToCatalog,
  addWirePresetToCatalog,
  commitInstallerEquipmentSelections,
  listInverterPresets,
  listWirePresets,
  persistEquipmentCatalog,
  wirePresetId,
} from "@/lib/residential-equipment-presets";
import type {
  ResidentialBrandOption,
  ResidentialProposalConfig,
  ResidentialWireBrand,
} from "@/lib/residential-requirements-schema";
import {
  INVERTER_PROPOSAL_BRAND_MAX,
  PANEL_PROPOSAL_BRAND_MAX,
  WIRE_PROPOSAL_BRAND_MAX,
} from "@/lib/residential-requirements-schema";
import { cn } from "@/lib/utils";
import { Cable, Cpu, DatabaseZap, Plus, ShieldCheck, Sun, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type Props = {
  config: ResidentialProposalConfig;
  onChange: (next: ResidentialProposalConfig) => void;
  isCommercial?: boolean;
};

function toggleBrand(
  list: ResidentialBrandOption[] | undefined,
  option: ResidentialBrandOption,
  max?: number
): ResidentialBrandOption[] {
  const cur = list ?? [];
  const key = (option.brandId ?? option.brand).toLowerCase();
  const exists = cur.some((b) => (b.brandId ?? b.brand).toLowerCase() === key);
  if (exists) return cur.filter((b) => (b.brandId ?? b.brand).toLowerCase() !== key);
  if (max != null && cur.length >= max) return cur;
  return [...cur, option];
}

function SectionTitle({
  icon: Icon,
  title,
  hint,
}: {
  icon: React.ElementType;
  title: string;
  hint?: string;
}) {
  return (
    <div className="mb-2">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
        <Icon className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden />
        {title}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function ResidentialEquipmentBrandsSection({ config, onChange, isCommercial = false }: Props) {
  const normalized = ensureBrandCatalog(config);
  const catalog = normalized.brandCatalog!;
  const catalogBrands = catalog.entries ?? [];
  const inverterPresets = listInverterPresets(catalog);
  const wirePresets = listWirePresets(catalog);
  const solar = config.solar;
  const pricing = config.pricing ?? {};
  const inverterAcKw = solar.inverterCapacityKw ?? solar.plantCapacityKw;
  const requiredInverterPhase = proposalInverterPhase(inverterAcKw);
  const selectedInverterPhase = config.equipmentSelection?.inverterPhase;
  const siteEngineering = config.siteEngineering;
  const panelOpts = config.panelBrandOptions ?? [];
  const invOpts = config.inverterBrandOptions ?? [];
  const wireOpts = pricing.wireBrandOptions?.length
    ? pricing.wireBrandOptions
    : pricing.wireBrand
      ? [pricing.wireBrand]
      : (["polycab"] as ResidentialWireBrand[]);

  const [addingInverter, setAddingInverter] = useState(false);
  const [newInverter, setNewInverter] = useState("");
  const [addingWire, setAddingWire] = useState(false);
  const [newWire, setNewWire] = useState("");
  const [addingPanel, setAddingPanel] = useState(false);
  const [newPanel, setNewPanel] = useState("");
  const [equipmentLibrary, setEquipmentLibrary] = useState<EquipmentLibrary | null>(null);
  const [equipmentLibraryError, setEquipmentLibraryError] = useState("");
  const [siteInputError, setSiteInputError] = useState("");

  const liveEngineering = useMemo(() => {
    if (!equipmentLibrary) return null;
    const targetAcKw = inverterAcKw;
    return calculateProposalEquipmentBasis({
      targetAcKw,
      servicePhase: pricing.connectionPhase,
      siteInputs: siteEngineering,
      targetDcAcRatio: config.equipmentSelection?.targetDcAcRatio,
      moduleCountOverride: moduleCountForResidential(solar),
      module: {
        catalogId: config.equipmentSelection?.moduleCatalogId,
        manufacturer: solar.brand,
        model: config.equipmentSelection?.moduleModel,
        watt: solar.watt,
      },
      inverter: {
        catalogId: config.equipmentSelection?.inverterCatalogId,
        manufacturer: config.inverterBrandOptions?.[0]?.brand,
        model: config.equipmentSelection?.inverterModel,
        ratedAcKw: targetAcKw,
        phase: proposalInverterPhase(targetAcKw, selectedInverterPhase ?? pricing.connectionPhase),
      },
    }, equipmentLibrary);
  }, [
    config.equipmentSelection?.inverterCatalogId,
    config.equipmentSelection?.inverterModel,
    config.equipmentSelection?.moduleCatalogId,
    config.equipmentSelection?.moduleModel,
    config.equipmentSelection?.targetDcAcRatio,
    equipmentLibrary,
    inverterAcKw,
    config.inverterBrandOptions,
    pricing.connectionPhase,
    selectedInverterPhase,
    siteEngineering,
    solar,
  ]);

  const recommendedInverters = useMemo(() =>
    equipmentLibrary && liveEngineering?.status === "invalid"
      ? recommendCompatibleInverters(equipmentLibrary, liveEngineering)
      : [],
    [equipmentLibrary, liveEngineering]
  );
  const sameBrandModelsToCheck = useMemo(() =>
    equipmentLibrary && liveEngineering?.status === "invalid"
      ? recommendSameBrandModelsToCheck(equipmentLibrary, liveEngineering)
      : [],
    [equipmentLibrary, liveEngineering]
  );
  const sameBrandHybridOptions = useMemo(() =>
    equipmentLibrary && liveEngineering?.status === "invalid" && liveEngineering.inverter.application !== "hybrid"
      ? recommendCompatibleInverters(equipmentLibrary, liveEngineering, undefined, "same_brand_hybrid")
      : [],
    [equipmentLibrary, liveEngineering]
  );
  const availabilityPending = [liveEngineering?.module.id, liveEngineering?.inverter.id].some((id) =>
    id && equipmentLibrary?.availability?.[id]?.status === "availability_pending");

  useEffect(() => {
    let active = true;
    fetch("/api/equipment-library", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ ok: boolean; data?: EquipmentLibrary; error?: string }>)
      .then((payload) => {
        if (!active) return;
        if (!payload.ok || !payload.data) throw new Error(payload.error || "Library unavailable");
        setEquipmentLibrary(payload.data);
      })
      .catch((reason) => {
        if (active) setEquipmentLibraryError(reason instanceof Error ? reason.message : "Library unavailable");
      });
    return () => {
      active = false;
    };
  }, []);

  const activeChip = isCommercial
    ? "border-indigo-500 bg-indigo-600 text-white"
    : "border-emerald-600 bg-emerald-600 text-white";
  const wireActiveChip = isCommercial
    ? "border-slate-900 bg-slate-900 text-white"
    : "border-emerald-700 bg-emerald-700 text-white";

  function emit(next: ResidentialProposalConfig) {
    onChange(commitInstallerEquipmentSelections(ensureBrandCatalog(next)));
  }

  function chooseRecommendedInverter(inverter: InverterProfile) {
    emit({
      ...config,
      solar: { ...solar, inverterCapacityKw: inverter.ratedAcKw },
      inverterBrandOptions: [
        { brand: inverter.manufacturer },
        ...invOpts.filter((entry) => equipmentManufacturerKey(entry.brand) !== equipmentManufacturerKey(inverter.manufacturer)),
      ],
      equipmentSelection: { ...config.equipmentSelection, inverterCatalogId: inverter.id, inverterModel: inverter.model, inverterPhase: inverter.phase },
    });
  }

  function patch(partial: Partial<ResidentialProposalConfig>) {
    emit({ ...config, ...partial });
  }

  function patchPricing(partial: Partial<NonNullable<ResidentialProposalConfig["pricing"]>>) {
    emit({ ...config, pricing: { ...pricing, ...partial } });
  }

  function patchPanelOptions(next: ResidentialBrandOption[]) {
    const trimmed = next.slice(0, PANEL_PROPOSAL_BRAND_MAX);
    const primary = trimmed[0];
    emit({
      ...config,
      panelBrandOptions: trimmed.length > 0 ? trimmed : undefined,
      solar: primary
        ? { ...solar, brand: primary.brand, brandId: primary.brandId }
        : solar,
    });
  }

  function patchWireOptions(next: ResidentialWireBrand[]) {
    const wireBrandOptions = next.slice(0, WIRE_PROPOSAL_BRAND_MAX);
    patchPricing({ wireBrandOptions, wireBrand: wireBrandOptions[0] ?? "polycab" });
  }

  function toggleWire(wire: string) {
    const id = wirePresetId(wire);
    const cur = wireOpts;
    if (cur.some((w) => wirePresetId(w) === id)) {
      patchWireOptions(cur.filter((w) => wirePresetId(w) !== id));
      return;
    }
    if (cur.length >= WIRE_PROPOSAL_BRAND_MAX) return;
    patchWireOptions([...cur, id]);
  }

  function addPanelSlot() {
    if (panelOpts.length >= PANEL_PROPOSAL_BRAND_MAX) return;
    const unused = catalogBrands.find(
      (b) => !panelOpts.some((p) => (p.brandId ?? p.brand) === b.brandId)
    );
    if (unused) {
      patchPanelOptions([...panelOpts, { brandId: unused.brandId, brand: unused.brand }]);
      return;
    }
    patchPanelOptions([...panelOpts, { brand: `Panel ${panelOpts.length + 1}` }]);
  }

  function commitNewInverter() {
    const name = newInverter.trim();
    if (!name) {
      setAddingInverter(false);
      setNewInverter("");
      return;
    }
    const nextCatalog = addInverterPresetToCatalog(catalog, name);
    const alreadySelected = invOpts.some((p) => p.brand.toLowerCase() === name.toLowerCase());
    const nextInv = alreadySelected ? invOpts : [...invOpts, { brand: name }].slice(0, INVERTER_PROPOSAL_BRAND_MAX);
    const next = ensureBrandCatalog({
      ...config,
      brandCatalog: nextCatalog,
      inverterBrandOptions: nextInv,
    });
    emit(next);
    persistEquipmentCatalog(next.brandCatalog!);
    setNewInverter("");
    setAddingInverter(false);
  }

  function commitNewWire() {
    const name = newWire.trim();
    if (!name) {
      setAddingWire(false);
      setNewWire("");
      return;
    }
    const nextCatalog = addWirePresetToCatalog(catalog, name);
    const id = wirePresetId(name);
    const cur = wireOpts;
    const nextWire =
      cur.some((w) => wirePresetId(w) === id) ? cur : [...cur, id].slice(0, WIRE_PROPOSAL_BRAND_MAX);
    const next = ensureBrandCatalog({
      ...config,
      brandCatalog: nextCatalog,
      pricing: { ...pricing, wireBrandOptions: nextWire, wireBrand: nextWire[0] ?? "polycab" },
    });
    emit(next);
    persistEquipmentCatalog(next.brandCatalog!);
    setNewWire("");
    setAddingWire(false);
  }

  function commitNewPanel() {
    const name = newPanel.trim();
    if (!name) {
      setAddingPanel(false);
      setNewPanel("");
      return;
    }
    let next = addCatalogBrand(normalized, name);
    const entry = next.brandCatalog?.entries?.find(
      (e) => e.brand.toLowerCase() === name.toLowerCase()
    );
    const cur = panelOpts;
    if (entry && cur.length < PANEL_PROPOSAL_BRAND_MAX && !cur.some((p) => p.brandId === entry.brandId)) {
      next = {
        ...next,
        panelBrandOptions: [...cur, { brandId: entry.brandId, brand: entry.brand }],
      };
    }
    emit(next);
    persistEquipmentCatalog(next.brandCatalog!);
    setNewPanel("");
    setAddingPanel(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <SectionTitle
          icon={Sun}
          title="Panel brands"
          hint="Selections saved for your next proposal · also in More → Rate card."
        />
        <div className="flex flex-wrap gap-2">
          {catalogBrands.map((b) => {
            const active = panelOpts.some((p) => (p.brandId ?? p.brand) === b.brandId);
            return (
              <button
                key={b.brandId}
                type="button"
                onClick={() => emit(applyActiveBrandToConfig(ensureBrandCatalog(config), b.brandId))}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                  active
                    ? "border-amber-500 bg-amber-50 text-amber-950 dark:bg-amber-950/40"
                    : "border-slate-200 text-slate-700 dark:border-white/15"
                )}
              >
                {b.brand}
              </button>
            );
          })}
          {!addingPanel && panelOpts.length < PANEL_PROPOSAL_BRAND_MAX ? (
            <button
              type="button"
              onClick={() => setAddingPanel(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              <Plus className="h-3 w-3" /> Add brand
            </button>
          ) : null}
          {panelOpts.length < PANEL_PROPOSAL_BRAND_MAX ? (
            <button
              type="button"
              onClick={addPanelSlot}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              <Plus className="h-3 w-3" /> Add slot
            </button>
          ) : null}
        </div>
        {addingPanel ? (
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
            <FloatingLabelInput
              label="New panel brand"
              value={newPanel}
              onChange={(e) => setNewPanel(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && commitNewPanel()}
              className="h-10 flex-1 rounded-lg text-sm font-semibold"
              autoFocus
            />
            <Button type="button" size="sm" onClick={commitNewPanel}>
              Save
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAddingPanel(false)}>
              Cancel
            </Button>
          </div>
        ) : null}
        {panelOpts.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {panelOpts.map((p, i) => (
              <li key={`p-${i}`} className="flex items-end gap-2">
                <FloatingLabelInput
                  label={`Panel ${i + 1}`}
                  value={p.brand}
                  onChange={(e) => {
                    const next = [...panelOpts];
                    next[i] = { ...p, brand: e.target.value };
                    patchPanelOptions(next);
                  }}
                  className="h-10 flex-1 rounded-lg text-sm font-semibold"
                />
                <button
                  type="button"
                  onClick={() => patchPanelOptions(panelOpts.filter((_, j) => j !== i))}
                  className="mb-0.5 flex h-10 w-10 items-center justify-center rounded-lg border text-slate-400 hover:text-rose-600"
                  title="Remove"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div>
        <SectionTitle
          icon={Cpu}
          title="Inverter brands"
          hint="Selections saved for your next proposal."
        />
        <div className="flex flex-wrap gap-2">
          {inverterPresets.map((name) => {
            const active = invOpts.some((p) => p.brand.toLowerCase() === name.toLowerCase());
            return (
              <button
                key={name}
                type="button"
                onClick={() =>
                  patch({
                    inverterBrandOptions: toggleBrand(invOpts, { brand: name }, INVERTER_PROPOSAL_BRAND_MAX),
                  })
                }
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                  active ? activeChip : "border-slate-200 text-slate-700 dark:border-white/15"
                )}
              >
                {name}
              </button>
            );
          })}
          {!addingInverter ? (
            <button
              type="button"
              onClick={() => setAddingInverter(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              <Plus className="h-3 w-3" /> Add brand
            </button>
          ) : null}
        </div>
        {addingInverter ? (
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
            <FloatingLabelInput
              label="New inverter brand"
              value={newInverter}
              onChange={(e) => setNewInverter(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && commitNewInverter()}
              className="h-10 flex-1 rounded-lg text-sm font-semibold"
              autoFocus
            />
            <Button type="button" size="sm" onClick={commitNewInverter}>
              Save
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAddingInverter(false)}>
              Cancel
            </Button>
          </div>
        ) : null}
        {invOpts.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {invOpts.map((p, i) => (
              <li key={`inv-${i}`} className="flex items-end gap-2">
                <FloatingLabelInput
                  label={`Inverter ${i + 1}`}
                  value={p.brand}
                  onChange={(e) => {
                    const next = [...invOpts];
                    next[i] = { brand: e.target.value };
                    patch({ inverterBrandOptions: next });
                  }}
                  className="h-10 flex-1 rounded-lg text-sm font-semibold"
                />
                <button
                  type="button"
                  onClick={() => patch({ inverterBrandOptions: invOpts.filter((_, j) => j !== i) })}
                  className="mb-0.5 flex h-10 w-10 items-center justify-center rounded-lg border text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div>
        <SectionTitle
          icon={DatabaseZap}
          title="Engineering design basis"
          hint="Choose exact models when available. Auto mode stays visibly indicative until a verified datasheet is present."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            Exact module model
            <select
              value={config.equipmentSelection?.moduleCatalogId ?? ""}
              onChange={(event) => {
                const selected = equipmentLibrary?.modules.find((entry) => entry.id === event.target.value);
                emit({
                  ...config,
                  solar: selected
                    ? { ...solar, brand: selected.manufacturer, watt: selected.watt }
                    : solar,
                  panelBrandOptions: selected
                    ? [
                        { brand: selected.manufacturer },
                        ...panelOpts.filter(
                          (entry) => entry.brand.toLowerCase() !== selected.manufacturer.toLowerCase()
                        ),
                      ]
                    : panelOpts,
                  equipmentSelection: {
                    ...config.equipmentSelection,
                    moduleCatalogId: selected?.id,
                    moduleModel: selected?.model,
                  },
                });
              }}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Auto match by brand + watt</option>
              {(equipmentLibrary?.modules ?? []).filter((entry) => !isEquipmentDiscontinued(equipmentLibrary, entry.id) ||
                entry.id === config.equipmentSelection?.moduleCatalogId).map((entry) => (
                <option key={entry.id} value={entry.id} disabled={isEquipmentDiscontinued(equipmentLibrary, entry.id)}>
                  {entry.manufacturer} {entry.model} · {entry.watt} W · {entry.verification.replace("_", " ")}
                  {equipmentLibrary?.availability?.[entry.id]?.status === "availability_pending" ? " · Availability pending" : ""}
                  {isEquipmentDiscontinued(equipmentLibrary, entry.id) ? " · Discontinued — replace" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            Exact inverter model
            <select
              value={config.equipmentSelection?.inverterCatalogId ?? ""}
              onChange={(event) => {
                const selected = equipmentLibrary?.inverters.find((entry) => entry.id === event.target.value);
                emit({
                  ...config,
                  solar: selected
                    ? { ...config.solar, inverterCapacityKw: selected.ratedAcKw }
                    : config.solar,
                  inverterBrandOptions: selected
                    ? [
                        { brand: selected.manufacturer },
                        ...invOpts.filter(
                          (entry) => entry.brand.toLowerCase() !== selected.manufacturer.toLowerCase()
                        ),
                      ]
                    : invOpts,
                  equipmentSelection: {
                    ...config.equipmentSelection,
                    inverterCatalogId: selected?.id,
                    inverterModel: selected?.model,
                    inverterPhase: selected?.phase ?? selectedInverterPhase,
                  },
                });
              }}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Auto match by brand + capacity</option>
              {(equipmentLibrary?.inverters ?? []).filter((entry) => entry.source.kind !== "design_envelope" &&
                (!isEquipmentDiscontinued(equipmentLibrary, entry.id) || entry.id === config.equipmentSelection?.inverterCatalogId)).sort((a, b) => {
                const selectedBrand = equipmentManufacturerKey(invOpts[0]?.brand);
                const priority = (brand: string) => brand === selectedBrand ? 0 : brand === "polycab" ? 1 : 2;
                const brandRank = priority(equipmentManufacturerKey(a.manufacturer)) - priority(equipmentManufacturerKey(b.manufacturer));
                if (brandRank) return brandRank;
                const verificationRank = Number(b.verification === "verified") - Number(a.verification === "verified");
                if (verificationRank) return verificationRank;
                return Math.abs(a.ratedAcKw - (solar.inverterCapacityKw ?? solar.plantCapacityKw)) -
                  Math.abs(b.ratedAcKw - (solar.inverterCapacityKw ?? solar.plantCapacityKw));
              }).map((entry) => (
                <option key={entry.id} value={entry.id} disabled={
                  isEquipmentDiscontinued(equipmentLibrary, entry.id) ||
                  (entry.gridConnectionVoltageV ?? 0) > 500 ||
                  (entry.phase === "single_phase" && proposalInverterPhase(entry.ratedAcKw) === "three_phase")
                }>
                  {entry.manufacturer} {entry.model} · {entry.ratedAcKw} kW · {entry.phase.replace("_", " ")} · {entry.verification.replace("_", " ")}
                  {entry.application === "hybrid" ? " · Hybrid" : ""}
                  {equipmentLibrary?.availability?.[entry.id]?.status === "availability_pending" ? " · Availability pending" : ""}
                  {isEquipmentDiscontinued(equipmentLibrary, entry.id) ? " · Discontinued — replace" : ""}
                  {(entry.gridConnectionVoltageV ?? 0) > 500 ? ` · Utility ${entry.gridConnectionVoltageV} V` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
            Inverter phase (AC)
            <select
              value={requiredInverterPhase ?? selectedInverterPhase ?? ""}
              disabled={requiredInverterPhase != null}
              onChange={(event) => {
                const value = event.target.value;
                const phase = value === "single_phase" || value === "three_phase" ? value : undefined;
                const previous = equipmentLibrary?.inverters.find((entry) => entry.id === config.equipmentSelection?.inverterCatalogId);
                const keepModel = !phase || previous?.phase === phase;
                patch({
                  equipmentSelection: {
                    ...config.equipmentSelection,
                    inverterPhase: phase,
                    ...(keepModel ? {} : { inverterCatalogId: undefined, inverterModel: undefined }),
                  },
                });
              }}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Auto match</option>
              <option value="single_phase">Single phase</option>
              <option value="three_phase">Three phase</option>
            </select>
            {requiredInverterPhase && <span className="block text-[11px] font-normal">Inverter ratings above 5 kW AC use three-phase.</span>}
          </label>
          <FloatingLabelInput
            label="Target DC/AC ratio"
            type="number"
            min="1"
            max="2"
            step="0.01"
            value={config.equipmentSelection?.targetDcAcRatio ?? 1.1}
            onChange={(event) =>
              patch({
                equipmentSelection: {
                  ...config.equipmentSelection,
                  targetDcAcRatio: Math.max(1, Math.min(2, Number(event.target.value) || 1.1)),
                },
              })
            }
            className="h-10 rounded-lg text-sm font-semibold"
          />
        </div>
        <details className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-white/15">
          <summary className="cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200">Site engineering inputs</summary>
          <p className="mb-3 mt-2 text-xs text-slate-600 dark:text-slate-300">
            Use design cell temperatures from the site assessment and the estimated rear-side current increase for bifacial modules. Empty fields use planning assumptions.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              ["minCellTempC", "Minimum cell temperature (°C)", -80, 25, DEFAULT_DESIGN_CELL_TEMPERATURES.minC],
              ["maxCellTempC", "Maximum cell temperature (°C)", 26, 125, DEFAULT_DESIGN_CELL_TEMPERATURES.maxC],
              ["rearCurrentGainPct", "Bifacial current gain (%)", 0, 100, 0],
              ["usableRoofAreaSqFt", "Surveyed usable roof area (sq ft)", 0.01, 10_000_000, ""],
            ] as const).map(([field, label, min, max, placeholder]) => (
              <label key={field} className="space-y-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>{label}</span>
                <input
                  key={siteEngineering?.[field] ?? "blank"}
                  type="number"
                  min={min}
                  max={max}
                  step="any"
                  placeholder={String(placeholder)}
                  defaultValue={siteEngineering?.[field] ?? ""}
                  onBlur={(event) => {
                    const fieldInput = event.currentTarget;
                    const nextValue = fieldInput.value === "" ? undefined : fieldInput.valueAsNumber;
                    if (!fieldInput.validity.valid) {
                      fieldInput.value = String(siteEngineering?.[field] ?? "");
                      setSiteInputError(`${label} must be between ${min} and ${max}.`);
                      return;
                    }
                    setSiteInputError("");
                    if (nextValue === siteEngineering?.[field]) return;
                    const site = siteEngineeringInputsSchema.parse({ ...siteEngineering, [field]: nextValue });
                    patch({ siteEngineering: Object.values(site).some((value) => value != null) ? site : undefined });
                  }}
                  className="ss-input block w-full text-sm"
                />
              </label>
            ))}
          </div>
          {siteInputError && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{siteInputError}</p>}
        </details>
        {equipmentLibrary?.pendingInverters.filter((entry) =>
          equipmentManufacturerKey(entry.manufacturer) === equipmentManufacturerKey(invOpts[0]?.brand) &&
          entry.ratedAcKw === (solar.inverterCapacityKw ?? solar.plantCapacityKw)
        ).map((entry) => (
          <p key={entry.model} className="mt-2 text-xs text-amber-800 dark:text-amber-300">
            {entry.manufacturer} {entry.model} · {entry.reason}{" "}
            <a href={entry.sourceUrl} target="_blank" rel="noreferrer" className="underline">OEM datasheet ↗</a>
          </p>
        ))}
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          {equipmentLibraryError
            ? `${equipmentLibraryError}. Auto design-envelope calculation will be used.`
            : equipmentLibrary
              ? `Library revision ${equipmentLibrary.revision}. Proposal creation freezes the selected datasheet and string calculation for audit safety.`
              : "Loading the online equipment library…"}
        </p>
        {liveEngineering ? (
          <div
            className={cn(
              "mt-3 rounded-xl border p-3",
              liveEngineering.status === "verified"
                ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/40 dark:bg-emerald-950/20"
                : liveEngineering.status === "invalid"
                  ? "border-red-200 bg-red-50/70 dark:border-red-900/40 dark:bg-red-950/20"
                  : "border-amber-200 bg-amber-50/70 dark:border-amber-900/40 dark:bg-amber-950/20"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                इंजीनियरिंग जाँच · {liveEngineering.status === "invalid" ? "बदलाव ज़रूरी" :
                  liveEngineering.status === "indicative" ? "प्रारंभिक अनुमान" : "मौजूदा आँकड़ों पर जोड़ पास"}
              </p>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {liveEngineering.moduleCount} modules · {liveEngineering.actualDcKw.toFixed(2)} kWp · DC/AC {liveEngineering.dcAcRatio.toFixed(2)}
              </p>
            </div>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
              Basis: {liveEngineering.module.manufacturer} {liveEngineering.module.model} ({liveEngineering.module.verification.replace("_", " ")})
              {" · "}{liveEngineering.inverter.manufacturer} {liveEngineering.inverter.model} ({liveEngineering.inverter.verification.replace("_", " ")})
              {" · "}{liveEngineering.inverter.phase === "three_phase" ? "Three-phase inverter" : "Single-phase inverter"}
              {" · "}{liveEngineering.site?.temperaturesFromSite ? "Entered cell temperatures" : "Planning cell temperatures"}
              {" · "}{liveEngineering.designCellTemperatures?.minC}°C / {liveEngineering.designCellTemperatures?.maxC}°C
              {liveEngineering.site?.inputs.rearCurrentGainPct != null && ` · Rear-side current +${liveEngineering.site.inputs.rearCurrentGainPct}%`}
            </p>
            {liveEngineering.site?.rearCurrentConfirmationPending && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">इस bifacial module के लिए साइट का rear-side current gain भरें।</p>}
            {availabilityPending && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">चुने गए मॉडल की उपलब्धता की पुष्टि बाकी है। ऑर्डर से पहले निर्माता से पूछें।</p>}
            {liveEngineering.site?.roofAreaCheck === "below_estimate" && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">सर्वे में मिली उपयोगी छत अनुमानित प्लानिंग क्षेत्र से कम है।</p>}
            {liveEngineering.connectionPhaseUpgradeRequired && <p className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
              इस प्रस्ताव में तीन-फेज़ इन्वर्टर है। ग्राहक का तीन-फेज़ कनेक्शन या DISCOM अपग्रेड पहले सुनिश्चित करें।
            </p>}
            <div className="mt-1 flex flex-wrap gap-3 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
              {liveEngineering.module.source.url ? (
                <a href={liveEngineering.module.source.url} target="_blank" rel="noreferrer">Module source ↗</a>
              ) : null}
              {liveEngineering.inverter.source.url ? (
                <a href={liveEngineering.inverter.source.url} target="_blank" rel="noreferrer">Inverter source ↗</a>
              ) : null}
            </div>
            <EngineeringExplainer design={liveEngineering} />
            <div className="mt-2 grid gap-2 text-[11px] sm:grid-cols-3">
              <p>
                <span className="font-bold">Strings:</span>{" "}
                {liveEngineering.mpptAssignments.length > 0
                  ? liveEngineering.mpptAssignments.map((assignment) =>
                      `MPPT ${assignment.mppt}: ${assignment.stringSizes.join(" + ")}`
                    ).join(" · ")
                  : "No valid arrangement"}
              </p>
              <p>
                <span className="font-bold">Cold Voc:</span>{" "}
                {liveEngineering.stringCount > 0 ? `${liveEngineering.maxStringVocColdV} V` : "—"}
              </p>
              <p>
                <span className="font-bold">Roof:</span>{" "}
                {liveEngineering.requiredRoofAreaSqFt > 0
                  ? `${liveEngineering.requiredRoofAreaSqFt.toLocaleString("en-IN")} sq ft (${liveEngineering.requiredRoofAreaM2} m²) incl. service clearance`
                  : "exact module dimensions required"}
              </p>
            </div>
            {liveEngineering.status === "invalid" ? (
              <div className="mt-3 rounded-lg border border-red-200 bg-white/80 p-3 dark:border-red-900/60 dark:bg-slate-950/40" role="alert">
                <p className="text-sm font-bold text-red-900 dark:text-red-200">यह मॉडल अभी क्यों नहीं चलेगा?</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {explainEngineeringInHindi(liveEngineering)}
                </p>
                <p className="mt-3 text-xs font-bold text-slate-900 dark:text-white">दूसरा इन्वर्टर चुनते समय क्या देखें?</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {minimumInverterRequirementsInHindi(liveEngineering).map((requirement) => <li key={requirement}>{requirement}</li>)}
                </ul>
                {sameBrandModelsToCheck.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-200">पहले इसी ब्रांड के मॉडल देखें · पुष्टि बाकी</p>
                    {sameBrandModelsToCheck.map(({ inverter, design }) => (
                      <div key={inverter.id} className="rounded-lg border border-amber-300 bg-amber-50/80 p-2 text-xs dark:border-amber-900/60 dark:bg-amber-950/20">
                        <p className="font-bold text-slate-900 dark:text-white">{inverter.manufacturer} {inverter.model} · {inverter.ratedAcKw} kW</p>
                        <p className="mt-1 leading-relaxed text-amber-950 dark:text-amber-100">
                          उपलब्ध डेटाशीट के MPPT आँकड़ों से {design.mpptAssignments.map(({ mppt, stringSizes }) => `MPPT ${mppt}: ${stringSizes.join("+")}`).join(" · ")} पैनल की योजना बनती है।
                          हर string के connector की करंट सीमा अभी पुष्टि में है; इसे installation के लिए final न मानें।
                          {inverter.ratedAcKw !== liveEngineering.targetAcKw ? ` यह ${liveEngineering.targetAcKw} kW के बजाय ${inverter.ratedAcKw} kW inverter है; उत्पादन और कीमत फिर जाँचें।` : ""}
                          {equipmentLibrary?.availability?.[inverter.id]?.status === "availability_pending" ? " बाज़ार में उपलब्धता भी निर्माता से पूछें।" : ""}
                        </p>
                        {inverter.source.url ? <a className="mt-1 inline-block font-semibold text-sky-700 underline dark:text-sky-300" href={inverter.source.url} target="_blank" rel="noreferrer">आधिकारिक डेटाशीट देखें ↗</a> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                {recommendedInverters.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">जाँचे हुए मॉडल · इसी ब्रांड को पहली प्राथमिकता</p>
                    {recommendedInverters.map(({ inverter, design }) => (
                      <div key={inverter.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {inverter.manufacturer} {inverter.model} · {inverter.ratedAcKw} kW
                            {inverter.manufacturer.toLowerCase() === liveEngineering.inverter.manufacturer.toLowerCase() ? " · आपका चुना ब्रांड" : ""}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            {design.mpptAssignments.map(({ mppt, stringSizes }) => `MPPT ${mppt}: ${stringSizes.join("+")}`).join(" · ")} पैनल
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            स्ट्रिंग का वोल्टेज गर्मी में कम से कम {design.minStringVmpHotV} V · ठंड में खुली स्ट्रिंग का वोल्टेज अधिकतम {design.maxStringVocColdV} V
                          </p>
                          {inverter.ratedAcKw !== liveEngineering.targetAcKw ? <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">क्षमता {liveEngineering.targetAcKw} से {inverter.ratedAcKw} kW होगी; कीमत और ग्रिड स्वीकृति फिर जाँचें।</p> : null}
                          {inverter.source.url ? <a className="text-[11px] font-semibold text-sky-700 underline dark:text-sky-300" href={inverter.source.url} target="_blank" rel="noreferrer">डेटाशीट देखें ↗</a> : null}
                        </div>
                        <button type="button" className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800" onClick={() => chooseRecommendedInverter(inverter)}>यह मॉडल चुनें</button>
                      </div>
                    ))}
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">चुनने के बाद साइट का तापमान, ग्रिड फेज और असली मॉडल नंबर जाँचें।</p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">इस क्षमता और फेज में इसी तरह का दूसरा जाँचा हुआ मॉडल नहीं मिला।</p>
                )}
                {sameBrandHybridOptions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">इसी ब्रांड का हाइब्रिड विकल्प</p>
                    {sameBrandHybridOptions.map(({ inverter, design }) => (
                      <div key={inverter.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 p-2 text-xs dark:border-slate-700">
                        <div>
                          <p className="font-bold">{inverter.manufacturer} {inverter.model} · {inverter.ratedAcKw} kW</p>
                          <p>पैनलों का जोड़ {design.stringSizes.join(" + ")} · {design.stringCount} स्ट्रिंग</p>
                          {inverter.source.url && <a className="font-semibold text-sky-700 underline dark:text-sky-300" href={inverter.source.url} target="_blank" rel="noreferrer">डेटाशीट देखें ↗</a>}
                        </div>
                        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 font-bold dark:border-slate-700" onClick={() => chooseRecommendedInverter(inverter)}>हाइब्रिड मॉडल चुनें</button>
                      </div>
                    ))}
                    <p className="text-xs text-slate-600 dark:text-slate-300">हाइब्रिड चुनने पर कीमत, ग्रिड स्वीकृति और बैटरी का दायरा फिर जाँचें।</p>
                  </div>
                )}
              </div>
            ) : null}
            {liveEngineering.status === "indicative" ? (
              <p className="mt-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                {liveEngineering.warnings.some((warning) => /connector/i.test(warning))
                  ? "इस inverter की डेटाशीट में हर string connector की करंट सीमा नहीं दी है। MPPT का कुल करंट सही दिखने पर भी सुरक्षित installation की पुष्टि नहीं हो सकती। निर्माता से यह सीमा लिखित में जाँचें या नीचे जाँचा हुआ दूसरा मॉडल चुनें।"
                  : "चुने गए पैनल या inverter के exact model की verified datasheet अभी library में नहीं है। यह शुरुआती अनुमान है; ऊपर exact model चुनें।"}
              </p>
            ) : null}
            {liveEngineering.errors.length > 0 || liveEngineering.warnings.length > 0 ? (
              <details className="mt-2 text-[11px] text-slate-700 dark:text-slate-300">
                <summary className="cursor-pointer font-semibold">तकनीकी विवरण</summary>
                <ul className="mt-1 list-disc space-y-1 pl-4 leading-relaxed">
                  {liveEngineering.errors.map((error) => <li className="text-red-800 dark:text-red-300" key={error}>{error}</li>)}
                  {liveEngineering.warnings.map((warning) => <li className="text-amber-900 dark:text-amber-200" key={warning}>{warning}</li>)}
                </ul>
              </details>
            ) : null}
          </div>
        ) : null}
      </div>

      <div>
        <SectionTitle
          icon={ShieldCheck}
          title="ACDB / DCDB brands"
          hint="Enter each distribution-box make separately. These exact values appear in the BOM."
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <FloatingLabelInput
            label="DCDB brand"
            value={config.protectionBrands?.dcdb ?? ""}
            onChange={(e) =>
              patch({
                protectionBrands: {
                  ...config.protectionBrands,
                  dcdb: e.target.value,
                },
              })
            }
            className="h-10 rounded-lg text-sm font-semibold"
          />
          <FloatingLabelInput
            label="ACDB brand"
            value={config.protectionBrands?.acdb ?? ""}
            onChange={(e) =>
              patch({
                protectionBrands: {
                  ...config.protectionBrands,
                  acdb: e.target.value,
                },
              })
            }
            className="h-10 rounded-lg text-sm font-semibold"
          />
        </div>
        <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-400">
          On proposal: DCDB —{" "}
          <span className="font-bold text-slate-900 dark:text-white">
            {config.protectionBrands?.dcdb?.trim() || "Final approved make"}
          </span>{" "}
          · ACDB —{" "}
          <span className="font-bold text-slate-900 dark:text-white">
            {config.protectionBrands?.acdb?.trim() || "Final approved make"}
          </span>
        </p>
      </div>

      <div>
        <SectionTitle
          icon={Cable}
          title="DC / AC wire"
          hint="Add custom wire brands — selections saved for your next proposal."
        />
        <div className="flex flex-wrap gap-2">
          {wirePresets.map((label) => {
            const id = wirePresetId(label);
            const active = wireOpts.some((w) => wirePresetId(w) === id);
            return (
              <button
                key={label}
                type="button"
                onClick={() => toggleWire(label)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                  active ? wireActiveChip : "border-slate-200 text-slate-700 dark:border-white/15"
                )}
              >
                {wireBrandDisplayName(id)}
              </button>
            );
          })}
          {!addingWire ? (
            <button
              type="button"
              onClick={() => setAddingWire(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              <Plus className="h-3 w-3" /> Add brand
            </button>
          ) : null}
        </div>
        {addingWire ? (
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
            <FloatingLabelInput
              label="New wire brand"
              value={newWire}
              onChange={(e) => setNewWire(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && commitNewWire()}
              className="h-10 flex-1 rounded-lg text-sm font-semibold"
              autoFocus
            />
            <Button type="button" size="sm" onClick={commitNewWire}>
              Save
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAddingWire(false)}>
              Cancel
            </Button>
          </div>
        ) : null}
        {wireOpts.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {wireOpts.map((w, i) => (
              <li key={`wire-${i}-${wirePresetId(w)}`} className="flex items-end gap-2">
                <FloatingLabelInput
                  label={`Wire ${i + 1}`}
                  value={wireBrandDisplayName(w)}
                  onChange={(e) => {
                    const next = [...wireOpts];
                    next[i] = wirePresetId(e.target.value);
                    patchWireOptions(next);
                  }}
                  className="h-10 flex-1 rounded-lg text-sm font-semibold"
                />
                <button
                  type="button"
                  onClick={() => patchWireOptions(wireOpts.filter((_, j) => j !== i))}
                  className="mb-0.5 flex h-10 w-10 items-center justify-center rounded-lg border text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-400">
          On proposal:{" "}
          <span className="font-bold text-slate-900 dark:text-white">
            {wireOpts.map((w) => wireBrandDisplayName(w)).join(" / ") || "—"}
          </span>
        </p>
      </div>
    </div>
  );
}
