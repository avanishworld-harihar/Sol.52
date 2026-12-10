"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { revalidateProjectHubCaches } from "@/lib/project-hub-cache";
import {
  fetchProjectDesigns,
  fetchProjectPanelLayout,
  fetchProjectSiteLayout,
  projectDesignsKey,
  projectPanelLayoutKey,
  projectSiteLayoutKey,
  type ProjectDesign,
  type ProjectListItem,
} from "@/lib/project-api-client";
import type { ProjectSiteLayout } from "@/lib/site-layout";
import type { ProjectPanelLayout } from "@/lib/panel-layout";
import { buildProposalEditHref } from "@/lib/proposal-edit-url";
import { projectDisplayName } from "@/lib/project-list-utils";
import { cn } from "@/lib/utils";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Layers,
  MapPinned,
  PenTool,
  RefreshCw,
  Sun,
  User,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import useSWR from "swr";
import type { OrgUsageSummary } from "@/lib/billing/usage-summary";

async function fetchBillingUsage(): Promise<OrgUsageSummary | null> {
  try {
    const res = await fetch("/api/billing/usage", { cache: "no-store" });
    const json = (await res.json()) as { ok?: boolean; data?: OrgUsageSummary | null };
    return json.ok ? json.data ?? null : null;
  } catch {
    return null;
  }
}

function useDesignStudioPlanGates() {
  const { data } = useSWR("billing-usage-design-gates", fetchBillingUsage, {
    revalidateOnFocus: false,
  });
  /** Soft-open when billing unavailable / not loaded. */
  const designStudioEnabled = data == null || data.available === false || data.designStudioEnabled !== false;
  const sldEnabled = data == null || data.available === false || data.sldEnabled !== false;
  return { designStudioEnabled, sldEnabled, showUpgrade: data?.showUpgrade === true };
}

const STRUCTURE_LABELS: Record<string, string> = {
  elevated: "Elevated",
  flush: "Flush mount",
  ground_mount: "Ground mount",
  other: "Other",
};

function formatHubDate(iso: string | null | undefined): string {
  if (!iso?.trim()) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function formatNum(value: number | null | undefined, suffix = ""): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${value.toLocaleString("en-IN")}${suffix}`;
}

function labelOrDash(value: string | null | undefined, labels?: Record<string, string>): string {
  if (!value?.trim()) return "—";
  return labels?.[value] ?? value.replace(/_/g, " ");
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3 border-b border-slate-100 py-2 last:border-0 dark:border-white/5">
      <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <span className="min-w-0 text-right text-xs font-semibold text-slate-800 dark:text-slate-100">
        {value}
      </span>
    </div>
  );
}

function DesignSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="page-lite-item border-slate-200/90 dark:border-white/10">
      <CardHeader className="pb-1 max-sm:px-3 max-sm:py-2 sm:pb-2">
        <CardTitle className="flex items-center gap-1.5 text-xs font-extrabold sm:gap-2 sm:text-sm">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">{children}</CardContent>
    </Card>
  );
}

function LinkedRecordsCard({ project }: { project: ProjectListItem }) {
  const proposalHref = buildProposalEditHref({
    leadId: project.lead_id,
    proposalId: project.primary_proposal_id,
  });
  const { designStudioEnabled, showUpgrade } = useDesignStudioPlanGates();
  return (
    <Card className="page-lite-item border-slate-200/90 dark:border-white/10">
      <CardContent className="flex flex-col gap-2 p-3 max-sm:p-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-4">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Design sources
          </p>
          <p className="mt-0.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
            {projectDisplayName(project)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            2D Design Studio is the source for roof + panels. Save syncs Hub design versions. Pricing
            stays in the proposal builder (Design/SLD are not inside the proposal).
          </p>
          {!designStudioEnabled ? (
            <p className="mt-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              Design Studio is not on your plan
              {showUpgrade ? " — upgrade to Pro (or higher) to enable." : "."}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {designStudioEnabled ? (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" asChild>
              <Link href={`/projects/${encodeURIComponent(project.id)}/design-studio`}>
                <MapPinned className="h-3.5 w-3.5" aria-hidden />
                Open Design Studio
                <ArrowUpRight className="h-3 w-3 opacity-60" aria-hidden />
              </Link>
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled>
              <MapPinned className="h-3.5 w-3.5" aria-hidden />
              Open Design Studio
            </Button>
          )}
          {project.lead_id ? (
            <>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" asChild>
                <Link href={`/customers/${encodeURIComponent(project.lead_id)}`}>
                  <User className="h-3.5 w-3.5" aria-hidden />
                  Open CRM
                  <ArrowUpRight className="h-3 w-3 opacity-60" aria-hidden />
                </Link>
              </Button>
              <Button type="button" variant="outline" size="sm" className="gap-1.5" asChild>
                <Link href={proposalHref}>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  Open proposal
                  <ArrowUpRight className="h-3 w-3 opacity-60" aria-hidden />
                </Link>
              </Button>
            </>
          ) : (
            <Button type="button" variant="outline" size="sm" className="gap-1.5" asChild>
              <Link href="/proposals">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                Open proposals hub
                <ArrowUpRight className="h-3 w-3 opacity-60" aria-hidden />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function DesignStatusStrip({
  designs,
  siteLayout,
  project,
  selected,
}: {
  designs: ProjectDesign[];
  siteLayout: ProjectSiteLayout | null;
  project: ProjectListItem;
  selected: ProjectDesign | null;
}) {
  const hasDesign = designs.length > 0;
  const hasSiteLayout = Boolean(siteLayout);

  return (
    <Card className="page-lite-item border-slate-200/90 dark:border-white/10">
      <CardContent className="flex flex-col gap-2 p-3 max-sm:p-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-1.5 max-sm:gap-1 sm:gap-2">
          <PenTool className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 sm:h-4 sm:w-4" aria-hidden />
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
              hasDesign
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
                : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"
            )}
          >
            {hasDesign ? (
              <>
                <CheckCircle2 className="h-3 w-3" aria-hidden />
                Design on file
              </>
            ) : (
              <>
                <Clock className="h-3 w-3" aria-hidden />
                No design version
              </>
            )}
          </span>
          {selected?.is_current ? (
            <span className="rounded-md bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-800 dark:bg-blue-900/40 dark:text-blue-200">
              Current version
            </span>
          ) : null}
          {hasDesign ? (
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {designs.length} version{designs.length === 1 ? "" : "s"}
              {selected?.version_label ? ` · ${selected.version_label}` : ""}
            </span>
          ) : null}
          {hasSiteLayout ? (
            <span className="rounded-md bg-teal-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-teal-800 dark:bg-teal-900/40 dark:text-teal-200">
              2D layout V{siteLayout?.version_number}
            </span>
          ) : null}
          {project.current_stage === "design" ? (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:bg-white/10 dark:text-slate-300">
              Active design stage
            </span>
          ) : null}
        </div>
        <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 max-sm:leading-snug sm:text-[11px]">
          2D roof editor available · Layout versions are saved separately
        </p>
      </CardContent>
    </Card>
  );
}

function DesignSignOffButton({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="gap-1.5"
      disabled={busy || done}
      onClick={() => {
        void (async () => {
          setBusy(true);
          try {
            const res = await fetch(
              `/api/projects/${encodeURIComponent(projectId)}/design-signoff`,
              { method: "POST" }
            );
            const json = (await res.json()) as { ok?: boolean; error?: string };
            if (!json.ok) throw new Error(json.error || "Sign-off failed");
            setDone(true);
          } catch {
            /* keep button enabled */
          } finally {
            setBusy(false);
          }
        })();
      }}
    >
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
      {done ? "Design signed off" : busy ? "Signing…" : "Customer design sign-off"}
    </Button>
  );
}

function SiteLayoutSummary({
  layout,
  panelLayout,
  projectId,
}: {
  layout: ProjectSiteLayout;
  panelLayout: ProjectPanelLayout | null;
  projectId: string;
}) {
  const [shareBusy, setShareBusy] = useState(false);
  const [sldShareBusy, setSldShareBusy] = useState(false);
  const { designStudioEnabled, sldEnabled } = useDesignStudioPlanGates();

  async function copyDesignPackLink() {
    if (!designStudioEnabled) return;
    setShareBusy(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/site-layout/share`,
        { method: "POST" }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { path?: string; url?: string | null; token?: string };
        error?: string;
      };
      if (!json.ok || !json.data?.token) {
        throw new Error(json.error || "Save Design Studio first.");
      }
      const href =
        json.data.url ||
        `${typeof window !== "undefined" ? window.location.origin : ""}${json.data.path}`;
      await navigator.clipboard.writeText(href);
    } catch {
      // Hub toast optional — silent fail with button label reset
    } finally {
      setShareBusy(false);
    }
  }

  async function copySldPackLink() {
    if (!sldEnabled) return;
    setSldShareBusy(true);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/panel-layout/share`,
        { method: "POST" }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { path?: string; url?: string | null; token?: string };
        error?: string;
      };
      if (!json.ok || !json.data?.token) {
        throw new Error(json.error || "Save panel layout in Design Studio first.");
      }
      const href =
        json.data.url ||
        `${typeof window !== "undefined" ? window.location.origin : ""}${json.data.path}`;
      await navigator.clipboard.writeText(href);
    } catch {
      /* silent */
    } finally {
      setSldShareBusy(false);
    }
  }

  const obstructionCount = Array.isArray(layout.obstructions_geojson)
    ? layout.obstructions_geojson.length
    : 0;
  return (
    <Card className="page-lite-item border-teal-200/90 bg-teal-50/40 dark:border-teal-900/50 dark:bg-teal-950/20">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-extrabold">
          <MapPinned className="h-4 w-4 text-teal-700 dark:text-teal-300" />
          2D Design Studio summary
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        {layout.map_snapshot_url ? (
          <div className="overflow-hidden rounded-xl border border-teal-100 bg-slate-950/5 dark:border-teal-900/50">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed Supabase URL */}
            <img
              src={layout.map_snapshot_url}
              alt={`Design Studio map snapshot · roof V${layout.version_number}`}
              className="aspect-[16/10] w-full object-cover"
            />
            <p className="px-2.5 py-1.5 text-[10px] font-medium text-teal-800/80 dark:text-teal-100/70">
              Map snapshot from last Save · Hub only (not on customer proposal)
            </p>
          </div>
        ) : layout.map_snapshot_path ? (
          <p className="rounded-lg border border-dashed border-teal-200/80 px-2.5 py-2 text-[11px] text-teal-900/70 dark:border-teal-800/50 dark:text-teal-100/70">
            Snapshot saved — refresh if thumbnail does not appear.
          </p>
        ) : (
          <p className="rounded-lg border border-dashed border-teal-200/80 px-2.5 py-2 text-[11px] text-teal-900/70 dark:border-teal-800/50 dark:text-teal-100/70">
            Save once in Design Studio to capture a map thumbnail here.
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-4">
          {[
            ["Roof V", `V${layout.version_number}`],
            ["Roof area", `${Math.round(layout.roof_area_sqft).toLocaleString("en-IN")} sq.ft`],
            ["Obstructions", obstructionCount.toLocaleString("en-IN")],
            ["Saved", formatHubDate(layout.created_at)],
          ].map(([label, value]) => (
            <div
              key={label}
              className="rounded-lg border border-teal-100 bg-white/80 px-3 py-2 dark:border-teal-900/50 dark:bg-white/[0.04]"
            >
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
              <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white">{value}</p>
            </div>
          ))}
        </div>
        {panelLayout ? (
          <div className="grid gap-2 sm:grid-cols-4">
            {[
              ["Panels V", `V${panelLayout.version_number}`],
              ["Modules", String(panelLayout.panel_count)],
              ["DC kW", panelLayout.dc_capacity_kw.toFixed(2)],
              ["Coverage", `${Math.round(panelLayout.coverage_pct)}%`],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border border-teal-100 bg-white/80 px-3 py-2 dark:border-teal-900/50 dark:bg-white/[0.04]"
              >
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  {label}
                </p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white">
                  {value}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-teal-900/70 dark:text-teal-100/70">
            No panel layout saved yet — open Design Studio and run Auto layout / Save.
          </p>
        )}
        <p className="text-[10px] leading-relaxed text-teal-900/70 dark:text-teal-100/70">
          Design pack print + share link stay outside the customer proposal. Save syncs panel count /
          DC kW into Hub design versions.
        </p>
        <div className="flex flex-wrap gap-2">
          {designStudioEnabled ? (
            <Button type="button" size="sm" className="gap-1.5" asChild>
              <Link href={`/projects/${encodeURIComponent(projectId)}/design-studio`}>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                Open Design Studio
              </Link>
            </Button>
          ) : (
            <Button type="button" size="sm" className="gap-1.5" disabled>
              Open Design Studio
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={shareBusy || !designStudioEnabled}
            onClick={() => void copyDesignPackLink()}
          >
            {shareBusy ? "Copying…" : "Copy Design pack link"}
          </Button>
          {panelLayout ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={sldShareBusy || !sldEnabled}
              onClick={() => void copySldPackLink()}
            >
              {sldShareBusy ? "Copying…" : "Copy SLD pack link"}
            </Button>
          ) : null}
          <DesignSignOffButton projectId={projectId} />
        </div>
      </CardContent>
    </Card>
  );
}

function DesignEmptyState({ project }: { project: ProjectListItem }) {
  const capacityHint =
    project.capacity_kw?.trim() ||
    (project.panel_count != null ? `${project.panel_count} panels` : null);

  return (
    <Card className="page-lite-item border-dashed border-slate-200 dark:border-white/10">
      <CardContent className="px-3 py-3 text-center max-sm:py-2.5 sm:px-4 sm:py-8">
        <PenTool className="mx-auto h-5 w-5 text-slate-300 dark:text-slate-600 sm:h-9 sm:w-9" aria-hidden />
        <p className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 sm:mt-3 sm:text-sm">
          No design version saved
        </p>
        <p className="mx-auto mt-1 max-w-md text-[11px] leading-snug text-slate-500 dark:text-slate-400 sm:text-xs sm:leading-relaxed">
          Start with the 2D roof layout, capture roof area and obstructions, then save the first
          site-layout version. Use Auto layout in Design Studio to place panels on the roof.
        </p>
        {capacityHint || project.panel_brand || project.inverter_brand ? (
          <div className="mx-auto mt-4 max-w-sm rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-left text-xs dark:border-white/5 dark:bg-white/[0.04]">
            <p className="font-bold uppercase tracking-wide text-slate-400">Project hints</p>
            {capacityHint ? (
              <p className="mt-1 font-medium text-slate-700 dark:text-slate-300">
                Capacity: {capacityHint}
              </p>
            ) : null}
            {project.panel_brand?.trim() ? (
              <p className="font-medium text-slate-700 dark:text-slate-300">
                Panels: {project.panel_brand}
              </p>
            ) : null}
            {project.inverter_brand?.trim() ? (
              <p className="font-medium text-slate-700 dark:text-slate-300">
                Inverter: {project.inverter_brand}
              </p>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function CapacitySummary({ design }: { design: ProjectDesign }) {
  const impliedDcKw =
    design.panel_count != null && design.panel_watt != null
      ? (design.panel_count * design.panel_watt) / 1000
      : null;

  return (
    <Card className="page-lite-item border-slate-200/90 dark:border-white/10">
      <CardContent className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "System size", value: formatNum(design.system_kw, " kW") },
          { label: "DC capacity", value: formatNum(impliedDcKw, " kW") },
          { label: "Annual yield", value: formatNum(design.annual_yield_kwh, " kWh") },
          {
            label: "Performance ratio",
            value:
              design.performance_ratio != null
                ? `${(design.performance_ratio * 100).toFixed(1)}%`
                : "—",
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-slate-100 bg-slate-50/80 px-2.5 py-1.5 dark:border-white/5 dark:bg-white/[0.04] max-sm:px-2 max-sm:py-1 sm:px-3 sm:py-2.5"
          >
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              {item.label}
            </p>
            <p className="mt-0.5 text-sm font-extrabold tabular-nums text-slate-900 dark:text-slate-50">
              {item.value}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function DesignDataView({ design }: { design: ProjectDesign }) {
  const hasStringInfo =
    design.string_count != null || design.modules_per_string != null;

  return (
    <div className="space-y-4">
      <CapacitySummary design={design} />

      <div className="grid gap-4 lg:grid-cols-2">
        <DesignSection
          title="System configuration"
          icon={<Cpu className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden />}
        >
          <DetailRow label="Version" value={`V${design.version_number}`} />
          <DetailRow label="Label" value={design.version_label?.trim() || "—"} />
          <DetailRow
            label="Structure type"
            value={labelOrDash(design.structure_type, STRUCTURE_LABELS)}
          />
          <DetailRow label="Created" value={formatHubDate(design.created_at)} />
        </DesignSection>

        <DesignSection
          title="Panel information"
          icon={<Sun className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden />}
        >
          <DetailRow label="Panel model" value={design.panel_model?.trim() || "—"} />
          <DetailRow label="Panel count" value={formatNum(design.panel_count)} />
          <DetailRow label="Panel wattage" value={formatNum(design.panel_watt, " W")} />
        </DesignSection>

        <DesignSection
          title="Inverter information"
          icon={<Zap className="h-4 w-4 text-purple-600 dark:text-purple-400" aria-hidden />}
        >
          <DetailRow label="Inverter model" value={design.inverter_model?.trim() || "—"} />
          <DetailRow label="Inverter size" value={formatNum(design.inverter_kw, " kW")} />
        </DesignSection>

        {hasStringInfo ? (
          <DesignSection
            title="String & layout"
            icon={<Layers className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden />}
          >
            <DetailRow label="String count" value={formatNum(design.string_count)} />
            <DetailRow
              label="Modules per string"
              value={formatNum(design.modules_per_string)}
            />
          </DesignSection>
        ) : null}

        {design.revision_notes?.trim() ? (
          <DesignSection
            title="Design notes"
            icon={<PenTool className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden />}
          >
            <p className="text-xs font-medium leading-relaxed text-slate-700 dark:text-slate-300">
              {design.revision_notes}
            </p>
          </DesignSection>
        ) : null}
      </div>
    </div>
  );
}

function VersionPicker({
  designs,
  selectedId,
  onSelect,
}: {
  designs: ProjectDesign[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  if (designs.length <= 1) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {designs.map((d) => (
        <button
          key={d.id}
          type="button"
          onClick={() => onSelect(d.id)}
          className={cn(
            "rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition",
            selectedId === d.id
              ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
              : "border-slate-200 text-slate-600 hover:border-slate-300 dark:border-white/10 dark:text-slate-400"
          )}
        >
          V{d.version_number}
          {d.is_current ? " · current" : ""}
        </button>
      ))}
    </div>
  );
}

function DesignSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-16 rounded-xl" />
      <Skeleton className="h-24 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}

export function ProjectHubDesignTab({
  project,
  enabled,
}: {
  project: ProjectListItem;
  enabled: boolean;
}) {
  const designsKey = enabled ? projectDesignsKey(project.id) : null;
  const siteLayoutKey = enabled ? projectSiteLayoutKey(project.id) : null;

  const {
    data: designs,
    error,
    isLoading,
    isValidating,
    mutate: mutateDesigns,
  } = useSWR(designsKey, fetchProjectDesigns, {
    revalidateOnFocus: false,
    dedupingInterval: 3_000,
  });
  const { data: siteLayout, mutate: mutateSiteLayout } = useSWR(
    siteLayoutKey,
    fetchProjectSiteLayout,
    { revalidateOnFocus: false, dedupingInterval: 3_000 }
  );
  const panelLayoutKey = enabled ? projectPanelLayoutKey(project.id) : null;
  const { data: panelLayout, mutate: mutatePanelLayout } = useSWR(
    panelLayoutKey,
    fetchProjectPanelLayout,
    { revalidateOnFocus: false, dedupingInterval: 3_000 }
  );
  const { designStudioEnabled, showUpgrade } = useDesignStudioPlanGates();

  const sortedDesigns = useMemo(() => {
    return [...(designs ?? [])].sort((a, b) => b.version_number - a.version_number);
  }, [designs]);

  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    if (!sortedDesigns.length) return;
    const valid = sortedDesigns.some((d) => d.id === selectedId);
    if (!valid) {
      setSelectedId(
        sortedDesigns.find((d) => d.is_current)?.id ?? sortedDesigns[0]!.id
      );
    }
  }, [sortedDesigns, selectedId]);

  const selectedDesign =
    sortedDesigns.find((d) => d.id === selectedId) ?? sortedDesigns[0] ?? null;

  const refresh = async () => {
    await revalidateProjectHubCaches(project.id);
    await Promise.all([mutateDesigns(), mutateSiteLayout(), mutatePanelLayout()]);
  };

  if (!enabled) return null;

  if (isLoading && !designs) {
    return (
      <div id="project-hub-panel-design" role="tabpanel" aria-labelledby="project-hub-tab-design-sub">
        <DesignSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <Card
        id="project-hub-panel-design"
        role="tabpanel"
        aria-labelledby="project-hub-tab-design-sub"
        className="border-red-200/90 bg-red-50/90 dark:border-red-900/50 dark:bg-red-950/30"
      >
        <CardContent className="space-y-3 p-5">
          <p className="text-sm font-extrabold text-red-800 dark:text-red-200">
            Could not load designs
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const hasDesigns = sortedDesigns.length > 0;

  return (
    <div
      id="project-hub-panel-design"
      role="tabpanel"
      aria-labelledby="project-hub-tab-design-sub"
      className="space-y-3 max-sm:space-y-2 sm:space-y-4"
    >
      <div className="flex flex-col gap-2 max-sm:gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        {hasDesigns ? (
          <VersionPicker
            designs={sortedDesigns}
            selectedId={selectedDesign?.id ?? selectedId}
            onSelect={setSelectedId}
          />
        ) : (
          <span />
        )}
        <div className="flex flex-wrap gap-2">
          {designStudioEnabled ? (
            <Button type="button" size="sm" className="gap-1.5" asChild>
              <Link href={`/projects/${encodeURIComponent(project.id)}/design-studio`}>
                <MapPinned className="h-3.5 w-3.5" aria-hidden />
                Open 2D Design Studio
              </Link>
            </Button>
          ) : (
            <Button type="button" size="sm" className="gap-1.5" disabled title="Upgrade plan to enable Design Studio">
              <MapPinned className="h-3.5 w-3.5" aria-hidden />
              Open 2D Design Studio
              {showUpgrade ? " (upgrade)" : ""}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={isValidating}
            onClick={() => void refresh()}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", isValidating && "animate-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        </div>
      </div>

      <LinkedRecordsCard project={project} />
      <DesignStatusStrip
        designs={sortedDesigns}
        siteLayout={siteLayout ?? null}
        project={project}
        selected={selectedDesign}
      />

      {siteLayout ? (
        <SiteLayoutSummary
          layout={siteLayout}
          panelLayout={panelLayout ?? null}
          projectId={project.id}
        />
      ) : null}

      {hasDesigns && selectedDesign ? (
        <DesignDataView design={selectedDesign} />
      ) : (
        <DesignEmptyState project={project} />
      )}
    </div>
  );
}
