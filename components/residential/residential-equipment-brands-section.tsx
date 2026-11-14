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
  resolveInverterProfile,
  resolveModuleProfile,
  type EquipmentLibrary,
} from "@/lib/equipment-library";
import { calculateEquipmentEngineering } from "@/lib/equipment-engineering";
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

  const liveEngineering = useMemo(() => {
    if (!equipmentLibrary) return null;
    const moduleProfile = resolveModuleProfile(equipmentLibrary, {
      catalogId: config.equipmentSelection?.moduleCatalogId,
      manufacturer: solar.brand,
      model: config.equipmentSelection?.moduleModel,
      watt: solar.watt,
    });
    const inverter = resolveInverterProfile(equipmentLibrary, {
      catalogId: config.equipmentSelection?.inverterCatalogId,
      manufacturer: config.inverterBrandOptions?.[0]?.brand,
      model: config.equipmentSelection?.inverterModel,
      ratedAcKw: solar.inverterCapacityKw ?? solar.plantCapacityKw,
      phase: pricing.connectionPhase,
    });
    return calculateEquipmentEngineering({
      targetAcKw: solar.inverterCapacityKw ?? solar.plantCapacityKw,
      targetDcAcRatio: config.equipmentSelection?.targetDcAcRatio,
      moduleCountOverride: solar.moduleCountOverride,
      module: moduleProfile,
      inverter,
    });
  }, [
    config.equipmentSelection?.inverterCatalogId,
    config.equipmentSelection?.inverterModel,
    config.equipmentSelection?.moduleCatalogId,
    config.equipmentSelection?.moduleModel,
    config.equipmentSelection?.targetDcAcRatio,
    equipmentLibrary,
    config.inverterBrandOptions,
    pricing.connectionPhase,
    solar.brand,
    solar.moduleCountOverride,
    solar.plantCapacityKw,
    solar.inverterCapacityKw,
    solar.watt,
  ]);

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
              {(equipmentLibrary?.modules ?? []).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.manufacturer} {entry.model} · {entry.watt} W · {entry.verification.replace("_", " ")}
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
                  },
                });
              }}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 dark:border-white/15 dark:bg-slate-950 dark:text-white"
            >
              <option value="">Auto match by brand + capacity</option>
              {(equipmentLibrary?.inverters ?? []).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.manufacturer} {entry.model} · {entry.ratedAcKw} kW · {entry.phase.replace("_", " ")} · {entry.verification.replace("_", " ")}
                </option>
              ))}
            </select>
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
                Live engineering · {liveEngineering.status}
              </p>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {liveEngineering.moduleCount} modules · {liveEngineering.actualDcKw.toFixed(2)} kWp · DC/AC {liveEngineering.dcAcRatio.toFixed(2)}
              </p>
            </div>
            <div className="mt-2 grid gap-2 text-[11px] sm:grid-cols-3">
              <p>
                <span className="font-bold">Strings:</span>{" "}
                {liveEngineering.stringSizes.length > 0 ? liveEngineering.stringSizes.join(" + ") : "invalid"}
              </p>
              <p>
                <span className="font-bold">Cold Voc:</span> {liveEngineering.maxStringVocColdV} V
              </p>
              <p>
                <span className="font-bold">Roof:</span>{" "}
                {liveEngineering.requiredRoofAreaSqFt > 0
                  ? `${liveEngineering.requiredRoofAreaSqFt.toLocaleString("en-IN")} sq ft (${liveEngineering.requiredRoofAreaM2} m²) incl. service clearance`
                  : "exact module dimensions required"}
              </p>
            </div>
            {[...liveEngineering.errors, ...liveEngineering.warnings].length > 0 ? (
              <p className="mt-2 text-[11px] font-semibold leading-relaxed text-slate-700 dark:text-slate-300">
                {[...liveEngineering.errors, ...liveEngineering.warnings].join(" ")}
              </p>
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
