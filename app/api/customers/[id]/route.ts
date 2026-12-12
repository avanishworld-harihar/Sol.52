import { invalidateLegacyActiveProjects } from "@/lib/project-list-server-cache";
import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { mapCustomerRow } from "@/lib/customers-map";
import { appendActivityEvent } from "@/lib/followup-store";
import { LEAD_STATUS_KEYS } from "@/lib/lead-status";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { bumpLeadStatus, onLeadMarkedWon, supabase, resolveLeadsTable } from "@/lib/supabase";
import { isWonLeadStatus } from "@/lib/project-store";
import { denyIfStrictUnauthenticated, resolveOrgScope } from "@/lib/auth/org-scope";
import { denyIfCannotAccessLead, isOrganizationMemberUser, mayChooseAssignee } from "@/lib/auth/data-access";

export const dynamic = "force-dynamic";

type RouteCtx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: RouteCtx) {
  try {
    const scope = await resolveOrgScope(req);
    const deniedAuth = denyIfStrictUnauthenticated(scope);
    if (deniedAuth) return deniedAuth;

    const { id } = await ctx.params;
    if (!id) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });

    const deniedAccess = await denyIfCannotAccessLead(id, scope);
    if (deniedAccess) return deniedAccess;
    const db = createSupabaseAdmin() ?? supabase;
    if (!db) return NextResponse.json({ ok: false, error: "db_unavailable" }, { status: 503 });
    const leadsTable = await resolveLeadsTable();
    if (!leadsTable) return NextResponse.json({ ok: false, error: "leads_table_missing" }, { status: 500 });
    const { data, error } = await db.from(leadsTable).select("*").eq("id", id).maybeSingle();
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    if (!data) return NextResponse.json({ ok: false, error: "lead_not_found" }, { status: 404 });

    if (req.nextUrl.searchParams.get("order_options") === "1") {
      const scopeOrg = data.organization_id ?? scope.organizationId;
      if (!scopeOrg) return NextResponse.json({ ok: false, error: "Customer organization unavailable." }, { status: 409 });
      const { data: proposals, error: proposalError } = await db.from("proposals")
        .select("id, location, system_kw, generated_at, ppt_input")
        .eq("lead_id", id).eq("organization_id", scopeOrg)
        .in("proposal_status", ["sent", "approved"])
        .order("generated_at", { ascending: false }).limit(30);
      if (proposalError) return NextResponse.json({ ok: false, error: "Could not load eligible proposals." }, { status: 503 });
      const { getLatestSnapshot } = await import("@/lib/proposal-snapshot-store");
      const { getProposalPricingByProposalId } = await import("@/lib/proposal-pricing-store");
      const options = await Promise.all((proposals ?? []).map(async proposal => {
        const snapshot = await getLatestSnapshot(proposal.id);
        const pricing = snapshot?.snapshot_data ?? await getProposalPricingByProposalId(proposal.id);
        return { id: proposal.id, site: proposal.location, kw: proposal.system_kw,
          generatedAt: proposal.generated_at, pricingSnapshotId: snapshot?.id ?? null, version: snapshot?.version ?? null,
          designVersion: proposal.ppt_input?.issuedDesignRevision?.version ?? null,
          amount: pricing?.final_amount_inr ?? null };
      }));
      return NextResponse.json({ ok: true, data: options });
    }

    const mapped = mapCustomerRow(data);
    if (isWonLeadStatus(mapped.status)) {
      let query = db.from("projects")
        .select("id, archived_at, official_name, site_address, current_stage, accepted_order").eq("lead_id", id).eq("record_type", "operational")
        .order("archived_at", { ascending: true, nullsFirst: true })
        .order("created_at", { ascending: false });
      if (scope.mode === "session" && scope.session) {
        query = query.eq("organization_id", scope.session.organizationId);
        if (scope.session.orgRole !== "company_admin") query = query.eq("assigned_to_user_id", scope.session.userId);
      }
      const { data: projects, error: projectError } = await query;
      if (projectError) return NextResponse.json({ ok: false, error: "Could not load customer projects." }, { status: 503 });
      const linkedProjects = (projects ?? []).map(project => ({
        id: project.id, archived_at: project.archived_at,
        site: project.accepted_order?.site || project.site_address || project.official_name,
        stage: project.current_stage,
      }));
      return NextResponse.json({ ok: true, data: { ...mapped, linked_projects: linkedProjects } });
    }
    return NextResponse.json({ ok: true, data: mapped });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Get failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/** PostgREST / Postgres: column not present on this deploy (migrations not run). */
function missingColumnFromPgError(message: string): string | null {
  const m = /Could not find the '([^']+)' column/i.exec(message);
  return m?.[1] ?? null;
}

/**
 * Update `leads` with optional v2 columns — drop any key PostgREST rejects so
 * edit-lead works on older DBs (e.g. before `consumer_id` / `survey_status`).
 */
async function updateLeadAdaptive(
  db: SupabaseClient,
  table: string,
  leadId: string,
  payload: Record<string, unknown>
): Promise<{ data: Record<string, unknown> | null; error: string | null }> {
  let attempt = { ...payload };
  for (let guard = 0; guard < 40 && Object.keys(attempt).length > 0; guard++) {
    const { data, error } = await db.from(table).update(attempt).eq("id", leadId).select("*").single();
    if (!error && data) {
      return { data: data as Record<string, unknown>, error: null };
    }
    const msg = error?.message ?? "";
    const miss = missingColumnFromPgError(msg);
    if (miss && miss in attempt) {
      delete attempt[miss];
      continue;
    }
    if (/last_touched_at/i.test(msg) && "last_touched_at" in attempt) {
      delete attempt.last_touched_at;
      continue;
    }
    return { data: null, error: msg || "Lead update failed" };
  }
  return { data: null, error: "Lead update exhausted retries" };
}

const patchSchema = z
  .object({
    status: z.enum(LEAD_STATUS_KEYS).optional(),
    name: z.string().min(1).max(160).optional(),
    consumer_name: z.string().max(200).optional().nullable(),
    city: z.string().min(1).max(160).optional(),
    state: z.string().max(120).optional(),
    discom: z.string().max(160).optional(),
    email: z.union([z.string().email().max(160), z.literal("")]).optional().nullable(),
    phone: z.string().max(40).optional().nullable(),
    monthly_bill: z.number().nonnegative().nullable().optional(),
    consumer_id: z.string().max(160).optional().nullable(),
    survey_status: z.string().max(40).optional().nullable(),
    area: z.enum(["urban", "rural"]).optional().nullable(),
    location: z.string().max(200).optional().nullable(),
    connection_type: z.string().max(40).optional().nullable(),
    assigned_to_user_id: z.string().uuid().optional().nullable()
  })
  .refine((v) => Object.keys(v).length > 0, { message: "Empty patch" });

export async function PATCH(req: NextRequest, ctx: RouteCtx) {
  try {
    const scope = await resolveOrgScope(req);
    const deniedAuth = denyIfStrictUnauthenticated(scope);
    if (deniedAuth) return deniedAuth;

    const { id: rawId } = await ctx.params;
    const id = decodeURIComponent(String(rawId ?? "")).trim();
    if (!id) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });

    const deniedAccess = await denyIfCannotAccessLead(id, scope);
    if (deniedAccess) return deniedAccess;

    const body = (await req.json()) as Record<string, unknown>;
    /** Soften client payloads so Zod does not reject common empty/invalid optionals. */
    if (body.area != null && body.area !== "urban" && body.area !== "rural") {
      body.area = null;
    }
    if (typeof body.status === "string") {
      const { normalizeLeadStatus } = await import("@/lib/lead-status");
      body.status = normalizeLeadStatus(body.status);
    }
    if (body.survey_status === "") body.survey_status = null;
    if (body.state === "") delete body.state;
    if (body.location === "") body.location = null;
    if (body.connection_type === "") body.connection_type = null;
    if (body.consumer_id === "") body.consumer_id = null;
    if (body.phone === "") body.phone = null;
    if (body.email === "") body.email = null;
    if (typeof body.monthly_bill === "string") {
      const n = Number(body.monthly_bill);
      body.monthly_bill = Number.isFinite(n) ? n : undefined;
    }

    const patch = patchSchema.parse(body);
    if (patch.assigned_to_user_id !== undefined) {
      if (!mayChooseAssignee(scope)) {
        return NextResponse.json({ ok: false, error: "Only company admin can reassign leads." }, { status: 403 });
      }
      if (
        patch.assigned_to_user_id &&
        scope.organizationId &&
        !(await isOrganizationMemberUser(scope.organizationId, patch.assigned_to_user_id))
      ) {
        return NextResponse.json({ ok: false, error: "Assignee is not a member of this organization." }, { status: 400 });
      }
    }

    /**
     * Status transitions go through `bumpLeadStatus` so `last_touched_at` is
     * stamped consistently with the proposal-sent auto-bump path.
     */
    if (patch.status && Object.keys(patch).length === 1) {
      // Fetch current status for pipeline history
      const db2 = createSupabaseAdmin() ?? supabase;
      let prevStatus = "new";
      if (db2) {
        const leadsTable2 = await resolveLeadsTable();
        if (leadsTable2) {
          const { data: cur } = await db2.from(leadsTable2).select("status").eq("id", id).maybeSingle();
          if (cur) prevStatus = String(cur.status ?? "new");
        }
      }
      const updated = await bumpLeadStatus(id, patch.status);
      if (!updated) {
        return NextResponse.json({ ok: false, error: "lead_not_found_or_db_unavailable" }, { status: 404 });
      }
      // Log status change + pipeline history in parallel
      void Promise.all([
        appendActivityEvent({
          leadId: id,
          eventType: "status_changed",
          meta: { from: prevStatus, to: patch.status },
        }),
        appendActivityEvent({
          leadId: id,
          eventType: "pipeline_stage_changed",
          meta: { from: prevStatus, to: patch.status },
        }),
        (async () => {
          const dbClient = createSupabaseAdmin() ?? supabase;
          if (dbClient) {
            try {
              await dbClient.from("pipeline_history").insert({
                lead_id: id,
                from_stage: prevStatus,
                to_stage: patch.status,
                changed_at: new Date().toISOString(),
              });
            } catch { /* best-effort */ }
          }
        })(),
      ]);
      invalidateLegacyActiveProjects();
      return NextResponse.json({ ok: true, data: mapCustomerRow(updated) });
    }

    /** Generic field patch (name / city / etc.) — also bumps last_touched_at. */
    const db = createSupabaseAdmin() ?? supabase;
    if (!db) {
      return NextResponse.json({ ok: false, error: "db_unavailable" }, { status: 503 });
    }
    const leadsTable = await resolveLeadsTable();
    if (!leadsTable) {
      return NextResponse.json({ ok: false, error: "leads_table_missing" }, { status: 500 });
    }

    let previousName: string | null = null;
    let previousStatus: string | null = null;
    if (patch.name || patch.status) {
      const { data: before, error: beforeError } = await db
        .from(leadsTable)
        .select("name, status")
        .eq("id", id)
        .maybeSingle();
      if (beforeError) return NextResponse.json({ ok: false, error: "Could not read the current customer." }, { status: 503 });
      previousStatus = before?.status ?? null;
      previousName = before?.name != null ? String(before.name) : null;
    }

    const updatePayload: Record<string, unknown> = {
      ...patch,
      last_touched_at: new Date().toISOString()
    };
    const { data: updatedRow, error: updateErr } = await updateLeadAdaptive(db, leadsTable, id, updatePayload);
    if (updateErr || !updatedRow) {
      const friendly =
        updateErr && /leads_phone_unique|duplicate key.*phone/i.test(updateErr)
          ? "This phone is already on another lead. Run migration 073 (household shared phone), or clear/change the phone."
          : updateErr ?? "Lead update failed";
      return NextResponse.json({ ok: false, error: friendly }, { status: 400 });
    }

    if (isWonLeadStatus(patch.status) && !isWonLeadStatus(previousStatus)) {
      await onLeadMarkedWon(id, updatedRow);
    }

    if (patch.name?.trim()) {
      try {
        const { propagateLeadNameChange } = await import("@/lib/crm-propagate-lead-name");
        await propagateLeadNameChange(db, id, patch.name.trim(), previousName);
      } catch (err) {
        console.warn("[PATCH customers] propagateLeadNameChange:", err);
      }
    } else if (patch.consumer_name !== undefined) {
      try {
        const { propagateLeadBillNameChange } = await import("@/lib/crm-propagate-lead-name");
        await propagateLeadBillNameChange(
          db,
          id,
          String(updatedRow.name ?? ""),
          updatedRow.consumer_name != null ? String(updatedRow.consumer_name) : null
        );
      } catch (err) {
        console.warn("[PATCH customers] propagateLeadBillNameChange:", err);
      }
    }

    const changedFields = Object.keys(patch).filter((k) => k !== "last_touched_at");
    void appendActivityEvent({
      leadId: id,
      eventType: "lead_edited",
      meta: { fields: changedFields },
    });
    invalidateLegacyActiveProjects();
    return NextResponse.json({ ok: true, data: mapCustomerRow(updatedRow) });
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")
        : error instanceof Error
          ? error.message
          : "Patch failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

/** Best-effort detach so FK / RLS on child tables cannot block lead delete. */
async function detachLeadReferences(
  db: SupabaseClient,
  leadId: string,
  leadName?: string | null
) {
  try {
    const { data: props } = await db
      .from("proposals")
      .select("id, ppt_input")
      .eq("lead_id", leadId);
    for (const p of props ?? []) {
      const row = p as { id: string; ppt_input?: Record<string, unknown> | null };
      const ppt = { ...(row.ppt_input ?? {}) };
      ppt.crmProfileDismissed = true;
      if (leadName?.trim()) ppt.crmDismissedName = leadName.trim();
      await db
        .from("proposals")
        .update({ lead_id: null, ppt_input: ppt })
        .eq("id", row.id);
    }
  } catch {
    try {
      await db.from("proposals").update({ lead_id: null }).eq("lead_id", leadId);
    } catch {
      /* ignore */
    }
  }

  try {
    await db.from("projects").update({ lead_id: null }).eq("lead_id", leadId);
  } catch {
    /* ignore */
  }

  const cascadeDeleteTables = [
    "activity_events",
    "followup_reminders",
    "lead_notes",
    "lead_visits",
    "pipeline_history",
  ];
  for (const table of cascadeDeleteTables) {
    try {
      await db.from(table).delete().eq("lead_id", leadId);
    } catch {
      /* optional tables */
    }
  }
}

export async function DELETE(req: NextRequest, ctx: RouteCtx) {
  try {
    const scope = await resolveOrgScope(req);
    const deniedAuth = denyIfStrictUnauthenticated(scope);
    if (deniedAuth) return deniedAuth;

    const { id: rawId } = await ctx.params;
    const id = decodeURIComponent(String(rawId ?? "")).trim();
    if (!id) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });

    const deniedAccess = await denyIfCannotAccessLead(id, scope);
    if (deniedAccess) return deniedAccess;
    if (scope.mode === "session" && scope.session?.orgRole !== "company_admin") {
      return NextResponse.json({ ok: false, error: "Only company admin can permanently delete a lead." }, { status: 403 });
    }

    const admin = createSupabaseAdmin();
    const db = admin ?? supabase;
    if (!db) {
      return NextResponse.json({ ok: false, error: "db_unavailable" }, { status: 503 });
    }

    const leadsTable = await resolveLeadsTable();
    if (!leadsTable) {
      return NextResponse.json({ ok: false, error: "leads_table_missing" }, { status: 500 });
    }

    const { data: existing, error: lookupErr } = await db
      .from(leadsTable)
      .select("id, name")
      .eq("id", id)
      .maybeSingle();
    if (lookupErr) {
      return NextResponse.json({ ok: false, error: lookupErr.message }, { status: 400 });
    }

    /** Idempotent: already gone → success (stale UI / double-click). */
    if (!existing) {
      return NextResponse.json({ ok: true, alreadyGone: true });
    }

    const leadName = existing.name != null ? String(existing.name) : null;
    await detachLeadReferences(db, id, leadName);

    const { data: deletedRows, error } = await db
      .from(leadsTable)
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          error: error.message || "delete_blocked",
          hint: admin
            ? "A related row may still reference this lead."
            : "Set SUPABASE_SERVICE_ROLE_KEY on Vercel, or run migration 013_leads_anon_delete.sql in Supabase.",
        },
        { status: 400 }
      );
    }

    const deleted = Array.isArray(deletedRows) ? deletedRows.length > 0 : Boolean(deletedRows);
    if (!deleted) {
      const { data: stillThere } = await db
        .from(leadsTable)
        .select("id")
        .eq("id", id)
        .maybeSingle();
      if (!stillThere) {
        return NextResponse.json({ ok: true, alreadyGone: true });
      }
      return NextResponse.json(
        {
          ok: false,
          error: "delete_blocked_by_rls",
          hint: admin
            ? "Delete returned 0 rows but lead still exists."
            : "Set SUPABASE_SERVICE_ROLE_KEY on Vercel (Settings → Environment Variables), then redeploy.",
        },
        { status: 403 }
      );
    }

    invalidateLegacyActiveProjects();
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
