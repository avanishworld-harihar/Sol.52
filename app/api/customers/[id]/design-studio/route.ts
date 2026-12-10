import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { authorizeLeadRequest, denyIfCannotAccessLead } from "@/lib/auth/data-access";
import { denyIfStrictUnauthenticated, resolveOrgScope } from "@/lib/auth/org-scope";
import { assertProjectDesignStudioAccess, assertOrgDesignStudioAccess } from "@/lib/billing/design-studio-entitlements";
import { isBillingEntitlementError } from "@/lib/billing/errors";
import { mapCustomerRow } from "@/lib/customers-map";
import { ensureDesignProjectForLead } from "@/lib/project-store";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { resolveLeadsTable, supabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type RouteCtx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: RouteCtx) {
  const { id: leadId } = await ctx.params;
  const denied = await authorizeLeadRequest(req, leadId);
  if (denied) return denied;
  const db = createSupabaseAdmin();
  if (!db) return NextResponse.json({ ok: false, error: "Design storage unavailable." }, { status: 503 });
  const { data, error } = await db.from("projects").select("id, design_workspace_name")
    .eq("design_customer_id", leadId).is("archived_at", null).order("design_workspace_name");
  if (error) return NextResponse.json({ ok: false, error: "Could not read site workspaces." }, { status: 503 });
  return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "no-store" } });
}

const workspaceRequest = z.object({ name: z.string().trim().min(1).max(80) });

/**
 * Ensure a soft (pre-Won) project for this lead and return Design Studio path.
 * Same DesignStudioClient route as Project Hub — no duplicate UI.
 */
export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { id: leadId } = await ctx.params;
    const scope = await resolveOrgScope(req);
    const denied = denyIfStrictUnauthenticated(scope) ?? await denyIfCannotAccessLead(leadId, scope);
    if (denied) return denied;
    if (!leadId?.trim()) {
      return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400 });
    }

    const db = createSupabaseAdmin() ?? supabase;
    if (!db) {
      return NextResponse.json({ ok: false, error: "db_unavailable" }, { status: 503 });
    }

    const leadsTable = await resolveLeadsTable();
    if (!leadsTable) {
      return NextResponse.json({ ok: false, error: "leads_table_missing" }, { status: 500 });
    }

    const { data: leadRow, error: leadErr } = await db
      .from(leadsTable)
      .select("*")
      .eq("id", leadId)
      .maybeSingle();

    if (leadErr) {
      return NextResponse.json({ ok: false, error: leadErr.message }, { status: 400 });
    }
    if (!leadRow) {
      return NextResponse.json({ ok: false, error: "lead_not_found" }, { status: 404 });
    }

    const mapped = mapCustomerRow(leadRow as Record<string, unknown>);
    const body = await req.text();
    if (body.trim()) {
      const input = workspaceRequest.safeParse(JSON.parse(body));
      if (!input.success) return NextResponse.json({ ok: false, error: "Enter a site name up to 80 characters." }, { status: 400 });
      const organizationId = leadRow.organization_id ?? (scope.mode === "legacy" ? scope.organizationId : null);
      const admin = createSupabaseAdmin();
      if (!organizationId || !admin) return NextResponse.json({ ok: false, error: "The customer must belong to an organization." }, { status: 409 });
      await assertOrgDesignStudioAccess(String(organizationId), req);
      const { data, error } = await admin.from("projects").insert({
        organization_id: organizationId,
        assigned_to_user_id: leadRow.assigned_to_user_id ?? null,
        design_customer_id: leadId,
        design_workspace_name: input.data.name,
        official_name: input.data.name,
        customer_name: mapped.consumer_name || mapped.name,
        current_stage: "survey",
        stage_status: "in_progress",
        dashboard_visible: false,
        record_type: "draft",
        project_origin: "design_workspace",
        status: "pending",
        install_progress: 0,
      }).select("id").single();
      if (error || !data) {
        return NextResponse.json({ ok: false, error: error?.code === "23505"
          ? "A design workspace already uses this name." : "Could not create the site workspace." },
        { status: error?.code === "23505" ? 409 : 503 });
      }
      return NextResponse.json({ ok: true, data: { projectId: data.id, path: "/projects/" + data.id + "/design-studio" } }, { status: 201 });
    }
    const project = await ensureDesignProjectForLead(leadId, {
      name: mapped.name,
      consumer_name: mapped.consumer_name,
      city: mapped.city,
      status: mapped.status,
    });

    if (!project?.id) {
      return NextResponse.json(
        { ok: false, error: "design_project_create_failed" },
        { status: 500 }
      );
    }

    const projectId = String(project.id);
    await assertProjectDesignStudioAccess(projectId, req);

    const path = `/projects/${encodeURIComponent(projectId)}/design-studio`;
    return NextResponse.json(
      {
        ok: true,
        data: {
          projectId,
          path,
          dashboardVisible: project.dashboard_visible !== false,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (isBillingEntitlementError(error)) {
      return NextResponse.json(
        { ok: false, error: error.message, code: error.code, details: error.details },
        { status: 402 }
      );
    }
    const message =
      error instanceof Error ? error.message : "design_studio_open_failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
