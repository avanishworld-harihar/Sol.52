/**
 * Sol.52 — Phase 3A Project Store.
 *
 * SERVER-ONLY database helpers for all Phase 3 project tables.
 * Pattern mirrors lib/supabase.ts and lib/followup-store.ts.
 * All functions use createSupabaseAdmin() for service-role access (RLS bypass).
 *
 * Organization resolution:
 *   resolveDefaultOrgId() returns the first active org — supports single-tenant
 *   Phase 3 deployments without requiring auth headers. Replace with JWT-scoped
 *   resolution in Phase 5.
 *
 * NEVER import in client components.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { mapLeadIdsToLatestProposalIds, supabase } from "@/lib/supabase";
import { calculateProjectHealth } from "@/lib/project-health";
import type { ProjectHealth } from "@/lib/project-health";
import type { ProjectStageId, ProjectStageStatus, NmSubstatus } from "@/lib/project-stages";
import { logProjectCreated } from "@/lib/project-activity-logger";
import { getTaskTemplatesForStage } from "@/lib/project-task-templates";
import { normalizeLeadStatus } from "@/lib/lead-status";
import { filterOutDemoSeedProjects } from "@/lib/demo-seed-data";
import {
  computePendingInr,
  countProjectsWithBalance,
  hasStoredContract,
  normalizeReceivedInr,
  sumPendingInr,
} from "@/lib/project-pending";

function db() {
  return createSupabaseAdmin() ?? supabase;
}

// ---------------------------------------------------------------------------
// Organization resolution (single-tenant Phase 3 helper)
// ---------------------------------------------------------------------------

/** PostgREST / Postgres: column not present on this deploy (migrations not run). */
export function missingColumnFromPgError(message: string): string | null {
  const m = /Could not find the '([^']+)' column/i.exec(message);
  return m?.[1] ?? null;
}

/**
 * Insert into `projects` — drop any key PostgREST rejects so create works on
 * DBs that have Phase 3 columns but missed legacy pipeline columns (004/005).
 */
export async function insertProjectAdaptive(
  client: SupabaseClient,
  payload: Record<string, unknown>
): Promise<{ data: Record<string, unknown> | null; error: string | null }> {
  let attempt = { ...payload };
  for (let guard = 0; guard < 40 && Object.keys(attempt).length > 0; guard++) {
    const { data, error } = await client.from("projects").insert(attempt).select("*").single();
    if (!error && data) {
      return { data: data as Record<string, unknown>, error: null };
    }
    const msg = error?.message ?? "";
    const miss = missingColumnFromPgError(msg);
    if (miss && miss in attempt) {
      delete attempt[miss];
      continue;
    }
    return { data: null, error: msg || "Project insert failed" };
  }
  return { data: null, error: "Project insert exhausted retries" };
}

/** Update while gracefully tolerating a not-yet-applied additive migration. */
export async function updateProjectAdaptive(
  client: SupabaseClient,
  id: string,
  payload: Record<string, unknown>
): Promise<{ data: Record<string, unknown> | null; error: string | null }> {
  const attempt = { ...payload };
  for (let guard = 0; guard < 40 && Object.keys(attempt).length > 0; guard++) {
    const { data, error } = await client.from("projects").update(attempt).eq("id", id).select("*").single();
    if (!error && data) return { data: data as Record<string, unknown>, error: null };
    const message = error?.message ?? "";
    const missing = missingColumnFromPgError(message);
    if (missing && missing in attempt) {
      delete attempt[missing];
      continue;
    }
    return { data: null, error: message || "Project update failed" };
  }
  return { data: null, error: "Project update exhausted retries" };
}

/** Returns the first active organization id, or null if none exists. */
export async function resolveDefaultOrgId(): Promise<string | null> {
  const client = db();
  if (!client) return null;
  const { data } = await client
    .from("organizations")
    .select("id")
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

const SITE_SURVEY_NEXT_ACTION = "Site survey pending";

export interface WonLeadProjectInput {
  name?: string | null;
  consumer_name?: string | null;
  city?: string | null;
}

/**
 * When a CRM lead is marked `won`, ensure a Phase 3 project row exists and is
 * visible on /projects (organization_id + dashboard_visible + not archived).
 * Reuses a pre-Won design project when Design Studio already created one.
 */
export async function ensureProjectForWonLead(
  leadId: string,
  lead?: WonLeadProjectInput
): Promise<Record<string, unknown> | null> {
  const client = db();
  if (!client || !leadId.trim()) return null;

  let orgId: string | null = null;
  let assignedToUserId: string | null = null;
  let createdByUserId: string | null = null;
  try {
    const { resolveLeadsTable } = await import("@/lib/supabase");
    const leadsTable = await resolveLeadsTable();
    if (leadsTable) {
      const { data: ownership } = await client
        .from(leadsTable)
        .select("organization_id, assigned_to_user_id, created_by_user_id")
        .eq("id", leadId)
        .maybeSingle();
      orgId = ownership?.organization_id ? String(ownership.organization_id) : null;
      assignedToUserId = ownership?.assigned_to_user_id ? String(ownership.assigned_to_user_id) : null;
      createdByUserId = ownership?.created_by_user_id ? String(ownership.created_by_user_id) : null;
    }
  } catch {
    // Pre-migration compatibility; organization fallback below.
  }
  orgId ??= await resolveDefaultOrgId();
  /** Project main title = bill name when present; lead contact used for brackets in UI. */
  const billName = lead?.consumer_name?.trim() || "";
  const contactName = lead?.name?.trim() || "";
  const displayName = billName || contactName || "Unnamed Project";
  const now = new Date().toISOString();

  const { data: leadProjects, error: lookupError } = await client
    .from("projects")
    .select("*")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: true })
    .limit(2);
  if (lookupError) return null;
  const existing = leadProjects?.[0];
  if ((leadProjects?.length ?? 0) > 1 || existing?.operational_site_key) return existing ?? null;

  if (existing) {
    const patch: Record<string, unknown> = { updated_at: now };
    if (orgId && !existing.organization_id) patch.organization_id = orgId;
    if (assignedToUserId && !existing.assigned_to_user_id) patch.assigned_to_user_id = assignedToUserId;
    /** Keep official_name as bill (main); refresh when consumer_name known. */
    if (billName) {
      patch.official_name = billName;
      patch.customer_name = billName;
    } else if (!existing.official_name && contactName) {
      patch.official_name = contactName;
      patch.customer_name = contactName;
    }
    if (existing.dashboard_visible === false) patch.dashboard_visible = true;
    if (existing.record_type !== "operational") patch.record_type = "operational";
    if (existing.project_origin !== "crm_won") patch.project_origin = "crm_won";
    if (existing.archived_at != null) patch.archived_at = null;
    if (!existing.current_stage) patch.current_stage = "survey";
    if (!existing.stage_status) patch.stage_status = "in_progress";

    let row = existing as Record<string, unknown>;
    if (Object.keys(patch).length > 1) {
      const { data, error } = await updateProjectAdaptive(client, String(existing.id), patch);
      if (!error && data) row = data;
    }

    const projectId = String(row.id);
    if (orgId) {
      await seedSurveyTasksIfEmpty(client, orgId, projectId);
      const { linkCustomerAssetsOnProjectCreate } = await import("@/lib/asset-link-store");
      void linkCustomerAssetsOnProjectCreate({
        organizationId: orgId,
        customerId: leadId,
        projectId,
      });
    }
    return row;
  }

  const insertPayload: Record<string, unknown> = {
    lead_id: leadId,
    official_name: displayName,
    customer_name: displayName,
    current_stage: "survey",
    stage_status: "in_progress",
    nm_substatus: "not_started",
    has_subsidy: false,
    amount_received_inr: 0,
    dashboard_visible: true,
    record_type: "operational",
    project_origin: "crm_won",
    status: "pending",
    install_progress: 0,
    next_action: SITE_SURVEY_NEXT_ACTION,
    detail: lead?.city?.trim() ? `Site: ${lead.city.trim()}` : null,
    updated_at: now,
  };
  if (orgId) insertPayload.organization_id = orgId;
  if (assignedToUserId) insertPayload.assigned_to_user_id = assignedToUserId;
  if (createdByUserId) insertPayload.created_by_user_id = createdByUserId;

  const { data, error } = await insertProjectAdaptive(client, insertPayload);
  if (error || !data) {
    console.warn("[ensureProjectForWonLead] insert failed:", error);
    return null;
  }

  const projectId = String(data.id);

  if (orgId) {
    await seedSurveyTasksIfEmpty(client, orgId, projectId);

    await logProjectCreated({
      organizationId: orgId,
      projectId,
      customerName: displayName,
    });

    const { linkCustomerAssetsOnProjectCreate } = await import("@/lib/asset-link-store");
    void linkCustomerAssetsOnProjectCreate({
      organizationId: orgId,
      customerId: leadId,
      projectId,
    });
  }

  return data;
}

/**
 * Soft project for Design Studio before CRM Won.
 * Same row / layouts as Won will use — hidden from Projects active list
 * (`dashboard_visible: false`) until `ensureProjectForWonLead`.
 */
export async function ensureDesignProjectForLead(
  leadId: string,
  lead?: WonLeadProjectInput & { status?: string | null }
): Promise<Record<string, unknown> | null> {
  if (isWonLeadStatus(lead?.status)) {
    return ensureProjectForWonLead(leadId, lead);
  }

  const client = db();
  if (!client || !leadId.trim()) return null;

  const orgId = await resolveDefaultOrgId();
  const billName = lead?.consumer_name?.trim() || "";
  const contactName = lead?.name?.trim() || "";
  const displayName = billName || contactName || "Unnamed Project";
  const now = new Date().toISOString();

  const { data: leadProjects, error: lookupError } = await client
    .from("projects")
    .select("*")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: true })
    .limit(2);
  if (lookupError) return null;
  const existing = leadProjects?.[0];
  if ((leadProjects?.length ?? 0) > 1 || existing?.operational_site_key) return existing ?? null;

  if (existing) {
    const patch: Record<string, unknown> = { updated_at: now };
    if (orgId && !existing.organization_id) patch.organization_id = orgId;
    if (billName) {
      patch.official_name = billName;
      patch.customer_name = billName;
    } else if (!existing.official_name && contactName) {
      patch.official_name = contactName;
      patch.customer_name = contactName;
    }
    /** Do not force visible — stay hidden until Won. */
    if (!existing.current_stage) patch.current_stage = "survey";
    if (!existing.stage_status) patch.stage_status = "in_progress";
    if (existing.record_type !== "draft") patch.record_type = "draft";
    if (existing.project_origin !== "design_workspace") patch.project_origin = "design_workspace";

    if (Object.keys(patch).length <= 1) return existing as Record<string, unknown>;

    const { data, error } = await updateProjectAdaptive(client, String(existing.id), patch);
    return (!error && data ? data : existing) as Record<string, unknown>;
  }

  const insertPayload: Record<string, unknown> = {
    lead_id: leadId,
    official_name: displayName,
    customer_name: displayName,
    current_stage: "survey",
    stage_status: "in_progress",
    nm_substatus: "not_started",
    has_subsidy: false,
    amount_received_inr: 0,
    /** Hidden from Projects tab until Won. */
    dashboard_visible: false,
    record_type: "draft",
    project_origin: "design_workspace",
    status: "pending",
    install_progress: 0,
    next_action: SITE_SURVEY_NEXT_ACTION,
    detail: lead?.city?.trim() ? `Site: ${lead.city.trim()}` : null,
    updated_at: now,
  };
  if (orgId) insertPayload.organization_id = orgId;

  const { data, error } = await insertProjectAdaptive(client, insertPayload);
  if (error || !data) {
    console.warn("[ensureDesignProjectForLead] insert failed:", error);
    return null;
  }

  if (orgId) {
    const { linkCustomerAssetsOnProjectCreate } = await import("@/lib/asset-link-store");
    void linkCustomerAssetsOnProjectCreate({
      organizationId: orgId,
      customerId: leadId,
      projectId: String(data.id),
    });
  }

  return data;
}

async function seedSurveyTasksIfEmpty(
  client: NonNullable<ReturnType<typeof db>>,
  orgId: string,
  projectId: string
): Promise<void> {
  const { count, error } = await client
    .from("project_tasks")
    .select("id", { count: "exact", head: true })
    .eq("project_id", projectId);
  if (error || (count ?? 0) > 0) return;

  const templates = getTaskTemplatesForStage("survey");
  if (templates.length === 0) return;
  const taskRows = templates.map((t) => ({
    organization_id: orgId,
    project_id: projectId,
    stage: "survey",
    title: t.title,
    description: t.description,
    is_blocking: t.is_blocking,
    sort_order: t.sort_order,
    status: "pending",
    is_template: true,
  }));
  await client.from("project_tasks").insert(taskRows);
}

/** Normalize a person/project name for orphan project ↔ won lead matching. */
function normalizeLinkName(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function leadLinkNames(lead: { name?: unknown; consumer_name?: unknown }): Set<string> {
  const names = new Set<string>();
  /** Only match orphan projects on the CRM person name — never bill/consumer name
   * (that incorrectly linked husband meter names onto wife projects). */
  const n = normalizeLinkName(String(lead.name ?? ""));
  if (n) names.add(n);
  return names;
}

function projectLinkNames(project: {
  official_name?: unknown;
  customer_name?: unknown;
}): string[] {
  return [project.official_name, project.customer_name]
    .map((v) => normalizeLinkName(String(v ?? "")))
    .filter(Boolean);
}

/**
 * Repair pass: won CRM leads must have a visible Phase 3 project row.
 * Covers leads marked won before auto-create shipped (e.g. Bharti Gupta).
 */
export async function syncWonLeadProjects(): Promise<void> {
  const client = db();
  if (!client) return;

  const { resolveLeadsTable } = await import("@/lib/supabase");
  const leadsTable = await resolveLeadsTable();
  if (!leadsTable) return;

  const { data: wonLeads, error: leadsErr } = await client
    .from(leadsTable)
    .select("id, name, consumer_name, city, status")
    .eq("status", "won")
    .limit(100);
  if (leadsErr || !wonLeads?.length) return;

  const leadIds = wonLeads.map((l) => String(l.id));
  const { data: linkedProjects } = await client
    .from("projects")
    .select("lead_id, organization_id")
    .in("lead_id", leadIds);

  const { data: orphanProjects } = await client
    .from("projects")
    .select("id, official_name, customer_name")
    .is("lead_id", null)
    .is("archived_at", null)
    .limit(200);

  const orgId = await resolveDefaultOrgId();
  const linked = new Map<string, { organization_id: string | null }>();
  for (const p of linkedProjects ?? []) {
    if (p.lead_id) linked.set(String(p.lead_id), { organization_id: p.organization_id as string | null });
  }

  const now = new Date().toISOString();

  for (const lead of wonLeads) {
    const id = String(lead.id);
    let row = linked.get(id);
    const names = leadLinkNames(lead);

    if (!row && names.size > 0 && orphanProjects?.length) {
      const match = orphanProjects.find((p) => {
        const pNames = projectLinkNames(p);
        return pNames.some((pn) => names.has(pn));
      });
      if (match) {
        const patch: Record<string, unknown> = { lead_id: id, updated_at: now };
        if (orgId) patch.organization_id = orgId;
        const { error: linkErr } = await client.from("projects").update(patch).eq("id", match.id);
        if (!linkErr) {
          row = { organization_id: orgId };
          linked.set(id, row);
        }
      }
    }

    const needsCreate = !row;
    const needsOrgRepair = Boolean(orgId && row && !row.organization_id);
    if (!needsCreate && !needsOrgRepair) continue;
    await ensureProjectForWonLead(id, {
      name: String(lead.name ?? ""),
      consumer_name:
        lead.consumer_name != null ? String(lead.consumer_name) : null,
      city: String(lead.city ?? ""),
    });
  }
}

/** Returns true when lead status is CRM-won (install handoff). */
export function isWonLeadStatus(status: string | null | undefined): boolean {
  return normalizeLeadStatus(String(status ?? "")) === "won";
}

/**
 * Hide dashboard-visible projects whose CRM lead is not Won yet.
 * Repairs legacy rows created when proposal auto-convert defaulted to visible.
 */
export async function repairPreWonProjectVisibility(): Promise<number> {
  const client = db();
  if (!client) return 0;

  const { resolveLeadsTable } = await import("@/lib/supabase");
  const leadsTable = await resolveLeadsTable();
  if (!leadsTable) return 0;

  const { data: rows, error } = await client
    .from("projects")
    .select("id, lead_id")
    .eq("dashboard_visible", true)
    .is("archived_at", null)
    .not("lead_id", "is", null)
    .limit(300);
  if (error || !rows?.length) return 0;

  const leadIds = [...new Set(rows.map((r) => String(r.lead_id)).filter(Boolean))];
  const { data: leads } = await client
    .from(leadsTable)
    .select("id, status")
    .in("id", leadIds);

  const wonIds = new Set<string>();
  for (const lead of leads ?? []) {
    if (isWonLeadStatus(String((lead as { status?: string }).status ?? ""))) {
      wonIds.add(String((lead as { id: string }).id));
    }
  }

  const toHide = rows
    .filter((r) => r.lead_id && !wonIds.has(String(r.lead_id)))
    .map((r) => String(r.id));
  if (toHide.length === 0) return 0;

  const now = new Date().toISOString();
  const { error: hideErr } = await client
    .from("projects")
    .update({ dashboard_visible: false, updated_at: now })
    .in("id", toHide);
  if (hideErr) {
    console.warn("[repairPreWonProjectVisibility]", hideErr.message);
    return 0;
  }
  return toHide.length;
}

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

export interface ProjectRow {
  id: string;
  lead_id: string | null;
  design_customer_id?: string | null;
  organization_id: string | null;
  assigned_to_user_id: string | null;
  created_by_user_id?: string | null;
  official_name: string | null;
  /** Legacy / alternate display column on some deploys. */
  customer_name?: string | null;
  // Phase 3 stage fields
  current_stage: ProjectStageId;
  stage_status: ProjectStageStatus;
  nm_substatus: NmSubstatus;
  project_code: string | null;
  start_date: string | null;
  target_completion: string | null;
  actual_completion: string | null;
  // Team
  assigned_manager_id: string | null;
  assigned_tech_id: string | null;
  // Site
  site_address: string | null;
  site_lat: number | null;
  site_lng: number | null;
  roof_type: string | null;
  // System
  system_type: string | null;
  panel_brand: string | null;
  inverter_brand: string | null;
  panel_count: number | null;
  structure_type: string | null;
  // Financial
  contract_amount_inr: number | null;
  amount_received_inr: number;
  // Net metering
  discom_application_no: string | null;
  nm_application_date: string | null;
  meter_serial_no: string | null;
  nm_activation_date: string | null;
  // Subsidy
  has_subsidy: boolean;
  // Legacy (kept for backward compat)
  status: string | null;
  install_progress: number;
  detail: string | null;
  capacity_kw: string | null;
  next_action: string | null;
  dashboard_visible: boolean;
  record_type: "operational" | "draft";
  project_origin: "legacy" | "manual" | "crm_won" | "design_workspace" | "proposal" | "imported";
  archived_at: string | null;
  accepted_order?: { proposal_id: string; site: string | null; capacity: string | null; amount_inr: number | null; design: { projectId: string; panelLayoutId: string; version: number } | null } | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectDetailRow extends ProjectRow {
  /** Raw DB value — source of truth for pending / collections. */
  stored_contract_amount_inr: number | null;
  /** Latest linked proposal pricing; not persisted until user sets contract. */
  proposal_suggested_contract_inr: number | null;
  /** max(0, stored − received); null when stored contract unset. */
  pending_inr: number | null;
  lead_name: string | null;
  lead_phone: string | null;
  lead_city: string | null;
  primary_proposal_id: string | null;
  manager_name: string | null;
  manager_phone: string | null;
  tech_name: string | null;
  tech_phone: string | null;
  health: ProjectHealth;
}

type ProposalLeadFallback = {
  capacity_kw: string | null;
  contract_amount_inr: number | null;
};

function suggestedContractFromProposalRow(row: Record<string, unknown>): number | null {
  const nested = row.proposal_pricing;
  if (Array.isArray(nested) && nested.length > 0) {
    const v = (nested[0] as { final_amount_inr?: unknown }).final_amount_inr;
    if (typeof v === "number" && Number.isFinite(v)) return v;
  } else if (nested && typeof nested === "object") {
    const v = (nested as { final_amount_inr?: unknown }).final_amount_inr;
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  if (typeof row.net_cost_inr === "number" && Number.isFinite(row.net_cost_inr)) {
    return row.net_cost_inr;
  }
  if (
    typeof row.gross_system_cost_inr === "number" &&
    Number.isFinite(row.gross_system_cost_inr)
  ) {
    return row.gross_system_cost_inr;
  }
  return null;
}

function enrichProjectDetailRow(
  project: ProjectRow,
  opts: {
    proposalFallback: ProposalLeadFallback;
    primaryProposalId: string | null;
    leadName: string | null;
    leadPhone: string | null;
    leadCity: string | null;
    managerName: string | null;
    managerPhone: string | null;
    techName: string | null;
    techPhone: string | null;
  }
): ProjectDetailRow {
  const storedContract = project.contract_amount_inr;
  const suggested = project.accepted_order ? project.accepted_order.amount_inr : opts.proposalFallback.contract_amount_inr;
  const displayContract = storedContract != null ? storedContract : suggested;
  const capacityKw =
    project.capacity_kw?.trim() || (project.accepted_order ? project.accepted_order.capacity : opts.proposalFallback.capacity_kw);

  return {
    ...project,
    stored_contract_amount_inr: storedContract,
    proposal_suggested_contract_inr: suggested,
    pending_inr: computePendingInr(storedContract, project.amount_received_inr),
    capacity_kw: capacityKw,
    contract_amount_inr: displayContract,
    primary_proposal_id: project.accepted_order?.proposal_id ?? opts.primaryProposalId,
    lead_name: opts.leadName,
    lead_phone: opts.leadPhone,
    lead_city: opts.leadCity,
    manager_name: opts.managerName,
    manager_phone: opts.managerPhone,
    tech_name: opts.techName,
    tech_phone: opts.techPhone,
    health: calculateProjectHealth(project),
  };
}

async function readProposalFallbackForLead(leadId: string | null): Promise<ProposalLeadFallback> {
  const client = db();
  if (!client || !leadId?.trim()) return { capacity_kw: null, contract_amount_inr: null };
  const { data, error } = await client
    .from("proposals")
    .select(
      "system_kw, net_cost_inr, gross_system_cost_inr, proposal_pricing(final_amount_inr)"
    )
    .eq("lead_id", leadId)
    .order("generated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return { capacity_kw: null, contract_amount_inr: null };

  const row = data as Record<string, unknown>;
  const systemKw = Number(row.system_kw);
  return {
    capacity_kw: Number.isFinite(systemKw) ? `${systemKw} kW` : null,
    contract_amount_inr: suggestedContractFromProposalRow(row),
  };
}

async function readLatestProposalFallbackByLeadIds(
  leadIds: string[]
): Promise<Record<string, ProposalLeadFallback>> {
  const uniq = [...new Set(leadIds.map((id) => id.trim()).filter(Boolean))];
  if (uniq.length === 0) return {};
  const client = db();
  if (!client) return {};

  const { data, error } = await client
    .from("proposals")
    .select(
      "lead_id, system_kw, net_cost_inr, gross_system_cost_inr, generated_at, proposal_pricing(final_amount_inr)"
    )
    .in("lead_id", uniq)
    .order("generated_at", { ascending: false });
  if (error || !Array.isArray(data)) return {};

  const out: Record<string, ProposalLeadFallback> = {};
  for (const row of data as Record<string, unknown>[]) {
    const leadId = row.lead_id != null ? String(row.lead_id) : "";
    if (!leadId || out[leadId]) continue;
    const systemKw = Number(row.system_kw);
    out[leadId] = {
      capacity_kw: Number.isFinite(systemKw) ? `${systemKw} kW` : null,
      contract_amount_inr: suggestedContractFromProposalRow(row),
    };
  }
  return out;
}

export interface InstallerProfileRow {
  id: string;
  organization_id: string;
  user_id: string | null;
  display_name: string;
  role: string;
  job_function: string;
  phone: string | null;
  email: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Project queries
// ---------------------------------------------------------------------------

/** Full project detail with lead + team joins. */
export async function getProjectDetail(projectId: string): Promise<ProjectDetailRow | null> {
  const client = db();
  if (!client) return null;

  const { data, error } = await client
    .from("projects")
    .select(`
      *,
      leads!projects_lead_id_fkey (
        name,
        phone,
        city
      ),
      manager:installer_profiles!projects_assigned_manager_id_fkey (
        display_name,
        phone
      ),
      tech:installer_profiles!projects_assigned_tech_id_fkey (
        display_name,
        phone
      )
    `)
    .eq("id", projectId)
    .maybeSingle();

  if (error || !data) return null;

  const row = data as Record<string, unknown>;
  const leads = row.leads as Record<string, unknown> | null;
  const manager = row.manager as Record<string, unknown> | null;
  const tech = row.tech as Record<string, unknown> | null;

  const base = { ...row } as Record<string, unknown>;
  delete base.leads;
  delete base.manager;
  delete base.tech;

  const project = base as unknown as ProjectRow;

  /** Repair stored "Name (Other Person)" titles and bill-honorific mixups. */
  try {
    const { projectDisplayName, stripParentheticalPersonSuffix } = await import(
      "@/lib/project-list-utils"
    );
    const leadNameRaw = leads ? String(leads.name ?? "") : "";
    const preview = {
      official_name: project.official_name,
      lead_name: leadNameRaw,
    } as import("@/lib/project-api-client").ProjectListItem;
    const cleanTitle = projectDisplayName(preview);
    if (cleanTitle && project.official_name !== cleanTitle) {
      await client
        .from("projects")
        .update({
          official_name: cleanTitle,
          customer_name: cleanTitle,
          updated_at: new Date().toISOString(),
        })
        .eq("id", project.id);
      project.official_name = cleanTitle;
    } else if (
      project.official_name &&
      stripParentheticalPersonSuffix(project.official_name) !== project.official_name
    ) {
      const stripped = stripParentheticalPersonSuffix(project.official_name);
      await client
        .from("projects")
        .update({
          official_name: stripped,
          customer_name: stripped,
          updated_at: new Date().toISOString(),
        })
        .eq("id", project.id);
      project.official_name = stripped;
    }

    /** If CRM lead name was overwritten with bill/husband honorific, restore from project title. */
    if (project.lead_id && leadNameRaw) {
      try {
        const { repairLeadNameFromLinkedProject } = await import("@/lib/crm-repair-lead-name");
        const restored = await repairLeadNameFromLinkedProject(
          client,
          String(project.lead_id),
          leadNameRaw
        );
        if (restored && leads) leads.name = restored;
      } catch {
        /* best-effort */
      }
    }
  } catch {
    /* best-effort */
  }

  const proposalFallback = await readProposalFallbackForLead(project.lead_id);
  const proposalByLead =
    project.lead_id ? await mapLeadIdsToLatestProposalIds([project.lead_id]) : {};

  return enrichProjectDetailRow(project, {
    proposalFallback,
    primaryProposalId: project.lead_id ? proposalByLead[project.lead_id] ?? null : null,
    leadName: leads ? String(leads.name ?? "") : null,
    leadPhone: leads ? String(leads.phone ?? "") : null,
    leadCity: leads ? String(leads.city ?? "") : null,
    managerName: manager ? String(manager.display_name ?? "") : null,
    managerPhone: manager ? String(manager.phone ?? "") : null,
    techName: tech ? String(tech.display_name ?? "") : null,
    techPhone: tech ? String(tech.phone ?? "") : null,
  });
}

/** List projects with optional filters. Returns rows with computed health. */
export async function listProjects(opts: {
  organizationId?: string | null;
  includeNullOrg?: boolean;
  assignedToUserId?: string | null;
  unassignedOnly?: boolean;
  stage?: string | null;
  view?: "active" | "completed" | "drafts" | "archived";
  limit?: number;
  offset?: number;
}): Promise<ProjectDetailRow[]> {
  const client = db();
  if (!client) return [];

  const view = opts.view ?? "active";
  const runQuery = async (withLifecycle: boolean) => {
    let query = client.from("projects").select(`
      *,
      leads!projects_lead_id_fkey ( name, phone, city ),
      manager:installer_profiles!projects_assigned_manager_id_fkey ( display_name, phone ),
      tech:installer_profiles!projects_assigned_tech_id_fkey ( display_name, phone )
    `);
    if (opts.organizationId) {
      query = opts.includeNullOrg
        ? query.or(`organization_id.eq.${opts.organizationId},organization_id.is.null`)
        : query.eq("organization_id", opts.organizationId);
    }
    if (opts.assignedToUserId) query = query.eq("assigned_to_user_id", opts.assignedToUserId);
    if (opts.unassignedOnly) query = query.is("assigned_to_user_id", null);
    if (opts.stage) query = query.eq("current_stage", opts.stage);

    if (view === "active") {
      if (withLifecycle) query = query.eq("record_type", "operational");
      query = query.eq("dashboard_visible", true).is("archived_at", null).neq("current_stage", "completed").is("actual_completion", null);
    } else if (view === "completed") {
      if (withLifecycle) query = query.eq("record_type", "operational");
      query = query.is("archived_at", null).or("current_stage.eq.completed,actual_completion.not.is.null");
    } else if (view === "drafts") {
      query = withLifecycle
        ? query.eq("record_type", "draft").is("archived_at", null)
        : query.eq("dashboard_visible", false).is("archived_at", null).neq("current_stage", "completed").is("actual_completion", null);
    } else {
      query = query.not("archived_at", "is", null);
    }
    return query.order("updated_at", { ascending: false }).range(
      opts.offset ?? 0,
      (opts.offset ?? 0) + (opts.limit ?? 100) - 1
    );
  };

  let { data, error } = await runQuery(true);
  if (error && missingColumnFromPgError(error.message) === "record_type") {
    ({ data, error } = await runQuery(false));
  }
  if (error || !Array.isArray(data)) return [];

  const rows = filterOutDemoSeedProjects(data as Record<string, unknown>[]);
  const leadIds = rows
    .map((row) => (row.lead_id != null ? String(row.lead_id) : ""))
    .filter(Boolean);
  const proposalByLead = await mapLeadIdsToLatestProposalIds(leadIds);
  const proposalFallbackByLead = await readLatestProposalFallbackByLeadIds(
    leadIds
  );

  return rows.map((row) => {
    const leads = row.leads as Record<string, unknown> | null;
    const manager = row.manager as Record<string, unknown> | null;
    const tech = row.tech as Record<string, unknown> | null;

    const base = { ...row };
    delete base.leads;
    delete base.manager;
    delete base.tech;

    const project = base as unknown as ProjectRow;
    const leadId = project.lead_id ?? null;
    const fallback = leadId ? proposalFallbackByLead[leadId] : undefined;

    return enrichProjectDetailRow(project, {
      proposalFallback: fallback ?? { capacity_kw: null, contract_amount_inr: null },
      primaryProposalId: leadId ? proposalByLead[leadId] ?? null : null,
      leadName: leads ? String(leads.name ?? "") : null,
      leadPhone: leads ? String(leads.phone ?? "") : null,
      leadCity: leads ? String(leads.city ?? "") : null,
      managerName: manager ? String(manager.display_name ?? "") : null,
      managerPhone: manager ? String(manager.phone ?? "") : null,
      techName: tech ? String(tech.display_name ?? "") : null,
      techPhone: tech ? String(tech.phone ?? "") : null,
    });
  });
}

export interface ProjectViewCounts {
  active: number;
  completed: number;
  drafts: number;
  archived: number;
}

/** Lightweight tab counts; avoids downloading every project four times. */
export async function getProjectViewCounts(
  organizationId?: string | null,
  assignedToUserId?: string | null
): Promise<ProjectViewCounts | null> {
  const client = db();
  if (!client) return null;

  const base = () => {
    let q = client.from("projects").select("id", { count: "exact", head: true });
    if (organizationId) q = q.eq("organization_id", organizationId);
    if (assignedToUserId) q = q.eq("assigned_to_user_id", assignedToUserId);
    return q;
  };

  const [active, completed, drafts, archived] = await Promise.all([
    base().eq("record_type", "operational").eq("dashboard_visible", true).is("archived_at", null).neq("current_stage", "completed").is("actual_completion", null),
    base().eq("record_type", "operational").is("archived_at", null).or("current_stage.eq.completed,actual_completion.not.is.null"),
    base().eq("record_type", "draft").is("archived_at", null),
    base().not("archived_at", "is", null),
  ]);

  if (active.error || completed.error || drafts.error || archived.error) {
    const missingLifecycle = [active.error, completed.error, drafts.error]
      .some((error) => error && missingColumnFromPgError(error.message) === "record_type");
    if (!missingLifecycle) return null;
    let fallback = client
      .from("projects")
      .select("dashboard_visible, archived_at, current_stage, actual_completion, detail, official_name, customer_name, project_code");
    if (organizationId) fallback = fallback.eq("organization_id", organizationId);
    if (assignedToUserId) fallback = fallback.eq("assigned_to_user_id", assignedToUserId);
    const { data, error } = await fallback;
    if (error || !Array.isArray(data)) return null;
    const rows = filterOutDemoSeedProjects(data as Record<string, unknown>[]);
    return {
      active: rows.filter((p) => !p.archived_at && p.dashboard_visible !== false && p.current_stage !== "completed" && !p.actual_completion).length,
      completed: rows.filter((p) => !p.archived_at && (p.current_stage === "completed" || p.actual_completion)).length,
      drafts: rows.filter((p) => !p.archived_at && p.dashboard_visible === false && p.current_stage !== "completed" && !p.actual_completion).length,
      archived: rows.filter((p) => Boolean(p.archived_at)).length,
    };
  }
  return {
    active: active.count ?? 0,
    completed: completed.count ?? 0,
    drafts: drafts.count ?? 0,
    archived: archived.count ?? 0,
  };
}

/** Dashboard stats aggregate for Phase 3 Operations Dashboard. */
export async function getProjectDashboardStats(
  organizationId?: string | null,
  assignedToUserId?: string | null
) {
  const client = db();
  if (!client) return null;

  let query = client
    .from("projects")
    .select(
      "id, current_stage, stage_status, target_completion, actual_completion, start_date, contract_amount_inr, amount_received_inr, archived_at, dashboard_visible, record_type, detail, official_name, customer_name, project_code, next_action, assigned_manager_id"
    )
    .is("archived_at", null)
    .eq("record_type", "operational");

  if (organizationId) {
    query = query.eq("organization_id", organizationId);
  }
  if (assignedToUserId) query = query.eq("assigned_to_user_id", assignedToUserId);

  const initialResult = await query;
  let data: Record<string, unknown>[] | null = initialResult.data as Record<string, unknown>[] | null;
  let error = initialResult.error;
  if (error && missingColumnFromPgError(error.message) === "record_type") {
    let fallback = client
      .from("projects")
      .select("id, current_stage, stage_status, target_completion, actual_completion, start_date, contract_amount_inr, amount_received_inr, archived_at, dashboard_visible, detail, official_name, customer_name, project_code, next_action, assigned_manager_id")
      .is("archived_at", null)
      .eq("dashboard_visible", true);
    if (organizationId) fallback = fallback.eq("organization_id", organizationId);
    if (assignedToUserId) fallback = fallback.eq("assigned_to_user_id", assignedToUserId);
    const fallbackResult = await fallback;
    data = fallbackResult.data as Record<string, unknown>[] | null;
    error = fallbackResult.error;
  }
  if (error || !Array.isArray(data)) return null;

  const allRows = filterOutDemoSeedProjects(data as Record<string, unknown>[]) as unknown as Pick<
    ProjectRow,
    | "id"
    | "current_stage"
    | "stage_status"
    | "target_completion"
    | "actual_completion"
    | "contract_amount_inr"
    | "amount_received_inr"
    | "archived_at"
    | "dashboard_visible"
    | "next_action"
    | "assigned_manager_id"
    | "start_date"
  >[];

  const rows = allRows.filter(
    (row) => row.current_stage !== "completed" && row.actual_completion == null
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const stageCounts: Record<string, number> = {};
  const healthCounts: Record<string, number> = {
    on_track: 0,
    attention_needed: 0,
    delayed: 0,
    blocked: 0,
  };
  let totalPipelineValue = 0;
  let totalReceived = 0;
  let todaysInstallations = 0;
  let nmPending = 0;
  let approvalPending = 0;
  let dueThisWeek = 0;
  let noNextAction = 0;
  let unassigned = 0;

  const financialRows = rows.map((row) => ({
    stored_contract_amount_inr: row.contract_amount_inr,
    amount_received_inr: row.amount_received_inr,
  }));

  for (const row of rows) {
    // Stage counts
    stageCounts[row.current_stage] = (stageCounts[row.current_stage] ?? 0) + 1;

    // Health counts
    const health = calculateProjectHealth(row);
    healthCounts[health] = (healthCounts[health] ?? 0) + 1;

    // Pipeline value / received (all active rows; unchanged from Phase 3A)
    if (hasStoredContract(row.contract_amount_inr)) {
      totalPipelineValue += Number(row.contract_amount_inr);
    }
    totalReceived += normalizeReceivedInr(row.amount_received_inr);

    // Operational counts
    if (row.current_stage === "installation" && row.stage_status === "in_progress") {
      todaysInstallations++;
    }
    if (row.current_stage === "net_metering") nmPending++;
    if (row.current_stage === "approval") approvalPending++;
    if (!row.next_action?.trim()) noNextAction++;
    if (!row.assigned_manager_id) unassigned++;
    if (row.target_completion) {
      const due = new Date(row.target_completion);
      due.setHours(0, 0, 0, 0);
      const days = Math.floor((due.getTime() - today.getTime()) / 86400000);
      if (days >= 0 && days <= 7) dueThisWeek++;
    }
  }

  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const completedThisMonth = allRows.filter((row) => {
    if (!row.actual_completion) return false;
    const completed = new Date(row.actual_completion);
    return !Number.isNaN(completed.getTime()) && completed >= monthStart;
  }).length;

  const totalPending = sumPendingInr(financialRows);
  const projectsWithBalance = countProjectsWithBalance(financialRows);

  return {
    total_projects: rows.length,
    stage_counts: stageCounts,
    health_counts: healthCounts,
    total_pipeline_value_inr: totalPipelineValue,
    total_received_inr: totalReceived,
    total_pending_inr: totalPending,
    projects_with_balance_count: projectsWithBalance,
    today_installations: todaysInstallations,
    nm_pending: nmPending,
    approval_pending: approvalPending,
    at_risk: (healthCounts.blocked ?? 0) + (healthCounts.delayed ?? 0),
    due_this_week: dueThisWeek,
    no_next_action: noNextAction,
    unassigned,
    completed_this_month: completedThisMonth,
  };
}

/** Row for Outstanding Collections sheet — active projects with stored contract and pending > 0. */
export interface OutstandingCollectionRow {
  project_id: string;
  official_name: string | null;
  lead_name: string | null;
  stored_contract_amount_inr: number;
  amount_received_inr: number;
  pending_inr: number;
}

/**
 * Outstanding collections list for Financial Module.
 * Filters: not archived, dashboard visible, stored contract set, pending_inr > 0.
 * Sort: pending_inr DESC (server-side).
 */
export async function listOutstandingCollections(
  organizationId?: string | null,
  assignedToUserId?: string | null
): Promise<OutstandingCollectionRow[]> {
  const client = db();
  if (!client) return [];

  let query = client
    .from("projects")
    .select(
      `
      id,
      official_name,
      contract_amount_inr,
      amount_received_inr,
      leads!projects_lead_id_fkey ( name )
    `
    )
    .is("archived_at", null)
    .eq("dashboard_visible", true)
    .not("contract_amount_inr", "is", null);

  if (organizationId) {
    query = query.eq("organization_id", organizationId);
  }
  if (assignedToUserId) query = query.eq("assigned_to_user_id", assignedToUserId);

  const { data, error } = await query;
  if (error || !Array.isArray(data)) return [];

  const rows: OutstandingCollectionRow[] = [];

  for (const raw of data as Record<string, unknown>[]) {
    const leads = raw.leads as Record<string, unknown> | null;
    const stored = raw.contract_amount_inr;
    const received = raw.amount_received_inr;
    const pending = computePendingInr(
      stored as number | null,
      received as number | null | undefined
    );
    if (pending == null || pending <= 0) continue;

    rows.push({
      project_id: String(raw.id),
      official_name:
        raw.official_name != null && String(raw.official_name).trim()
          ? String(raw.official_name)
          : null,
      lead_name:
        leads?.name != null && String(leads.name).trim() ? String(leads.name) : null,
      stored_contract_amount_inr: Number(stored),
      amount_received_inr: normalizeReceivedInr(received as number | null | undefined),
      pending_inr: pending,
    });
  }

  rows.sort((a, b) => b.pending_inr - a.pending_inr);
  return rows;
}

// ---------------------------------------------------------------------------
// Installer profiles
// ---------------------------------------------------------------------------

export async function listInstallerProfiles(opts: {
  organizationId: string;
  activeOnly?: boolean;
}): Promise<InstallerProfileRow[]> {
  const client = db();
  if (!client) return [];
  let query = client
    .from("installer_profiles")
    .select("*")
    .eq("organization_id", opts.organizationId);
  if (opts.activeOnly !== false) {
    query = query.eq("is_active", true);
  }
  const { data, error } = await query.order("display_name");
  if (error || !Array.isArray(data)) return [];
  return data as InstallerProfileRow[];
}

// ---------------------------------------------------------------------------
// Survey
// ---------------------------------------------------------------------------

export interface ProjectSurveyRow {
  id: string;
  organization_id: string;
  project_id: string;
  surveyed_by_id: string | null;
  survey_date: string | null;
  site_address: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  roof_type: string | null;
  roof_area_sqft: number | null;
  shadow_free_sqft: number | null;
  roof_height_ft: number | null;
  roof_condition: string | null;
  roof_orientation: string | null;
  consumer_number: string | null;
  sanction_load_kw: number | null;
  connected_load_kw: number | null;
  meter_type: string | null;
  transformer_distance_m: number | null;
  meter_location: string | null;
  db_location: string | null;
  existing_earthing: boolean;
  available_area_sqft: number | null;
  proposed_capacity_kw: number | null;
  shadow_analysis_note: string | null;
  annual_irradiation: number | null;
  has_dg: boolean;
  dg_kva: number | null;
  battery_required: boolean;
  battery_capacity_kwh: number | null;
  existing_inverter: boolean;
  existing_inverter_kw: number | null;
  project_category: string;
  structure_floor: number | null;
  special_notes: string | null;
  created_at: string;
  updated_at: string;
}

export async function getProjectSurvey(projectId: string): Promise<ProjectSurveyRow | null> {
  const client = db();
  if (!client) return null;
  const { data, error } = await client
    .from("project_site_surveys")
    .select("*")
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) return null;
  return data as ProjectSurveyRow | null;
}

// ---------------------------------------------------------------------------
// Designs
// ---------------------------------------------------------------------------

export interface ProjectDesignRow {
  id: string;
  organization_id: string;
  project_id: string;
  version_number: number;
  version_label: string | null;
  is_current: boolean;
  created_by_id: string | null;
  revision_notes: string | null;
  system_kw: number | null;
  panel_count: number | null;
  panel_watt: number | null;
  panel_model: string | null;
  inverter_kw: number | null;
  inverter_model: string | null;
  structure_type: string | null;
  string_count: number | null;
  modules_per_string: number | null;
  annual_yield_kwh: number | null;
  performance_ratio: number | null;
  created_at: string;
}

export async function listProjectDesigns(projectId: string): Promise<ProjectDesignRow[]> {
  const client = db();
  if (!client) return [];
  const { data, error } = await client
    .from("project_designs")
    .select("*")
    .eq("project_id", projectId)
    .order("version_number", { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data as ProjectDesignRow[];
}

export async function getNextDesignVersion(projectId: string): Promise<number> {
  const client = db();
  if (!client) return 1;
  const { data } = await client
    .from("project_designs")
    .select("version_number")
    .eq("project_id", projectId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? (data as { version_number: number }).version_number + 1 : 1;
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export interface ProjectTaskRow {
  id: string;
  organization_id: string;
  project_id: string;
  stage: string;
  title: string;
  description: string | null;
  is_blocking: boolean;
  status: string;
  assigned_to_id: string | null;
  due_date: string | null;
  completed_at: string | null;
  completed_by_id: string | null;
  sort_order: number;
  is_template: boolean;
  created_at: string;
  updated_at: string;
}

export async function listProjectTasks(
  projectId: string,
  stageFilter?: string | null
): Promise<ProjectTaskRow[]> {
  const client = db();
  if (!client) return [];
  let query = client
    .from("project_tasks")
    .select("*")
    .eq("project_id", projectId);
  if (stageFilter) {
    query = query.eq("stage", stageFilter);
  }
  const { data, error } = await query
    .order("stage")
    .order("sort_order")
    .order("created_at");
  if (error || !Array.isArray(data)) return [];
  return data as ProjectTaskRow[];
}

// ---------------------------------------------------------------------------
// Activity log
// ---------------------------------------------------------------------------

export interface ActivityLogRow {
  id: string;
  organization_id: string;
  project_id: string;
  event_type: string;
  event_title: string;
  event_description: string | null;
  metadata_json: Record<string, unknown>;
  created_by_id: string | null;
  created_at: string;
}

export async function listProjectActivity(
  projectId: string,
  opts: { limit?: number; before?: string | null }
): Promise<ActivityLogRow[]> {
  const client = db();
  if (!client) return [];
  let query = client
    .from("project_activity_log")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(Math.min(100, opts.limit ?? 50));
  if (opts.before) {
    query = query.lt("created_at", opts.before);
  }
  const { data, error } = await query;
  if (error || !Array.isArray(data)) return [];
  return data as ActivityLogRow[];
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export interface ProjectCommentRow {
  id: string;
  organization_id: string;
  project_id: string;
  comment: string;
  parent_comment_id: string | null;
  is_pinned: boolean;
  created_by_id: string | null;
  created_at: string;
  updated_at: string;
}

export async function listProjectComments(projectId: string): Promise<ProjectCommentRow[]> {
  const client = db();
  if (!client) return [];
  // Pinned first, then by created_at DESC
  const { data, error } = await client
    .from("project_comments")
    .select("*")
    .eq("project_id", projectId)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data as ProjectCommentRow[];
}
