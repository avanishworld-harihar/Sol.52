import { invalidateLegacyActiveProjects } from "@/lib/project-list-server-cache";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { supabase } from "@/lib/supabase";
import { getProjectDetail } from "@/lib/project-store";
import { logProjectActivity } from "@/lib/project-activity-logger";
import { denyIfCrossOrg, denyIfStrictUnauthenticated, resolveOrgScope } from "@/lib/auth/org-scope";
import { fetchProjectOrgId } from "@/lib/auth/resource-org";
import { denyIfCannotAccessProject } from "@/lib/auth/data-access";

export const dynamic = "force-dynamic";
type RouteCtx = { params: Promise<{ id: string }> };

const schema = z.object({
  completion_date: z.string().date(),
  testing_confirmed: z.literal(true),
  exception_reason: z.string().trim().min(8).max(500).optional(),
  note: z.string().max(500).optional().nullable(),
  created_by_id: z.string().uuid().optional().nullable(),
});

export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const scope = await resolveOrgScope(req);
    const denied = denyIfStrictUnauthenticated(scope);
    if (denied) return denied;
    const { id } = await ctx.params;
    const deniedAccess = await denyIfCannotAccessProject(id, scope);
    if (deniedAccess) return deniedAccess;
    const deniedOrg = denyIfCrossOrg(await fetchProjectOrgId(id), scope);
    if (deniedOrg) return deniedOrg;

    const parsed = schema.parse(await req.json());
    const client = createSupabaseAdmin() ?? supabase;
    if (!client) return NextResponse.json({ ok: false, error: "db_unavailable" }, { status: 503 });
    const current = await getProjectDetail(id);
    if (!current) return NextResponse.json({ ok: false, error: "project_not_found" }, { status: 404 });

    if (current.current_stage === "completed") return NextResponse.json({ ok: true, data: current });
    if (current.archived_at || current.record_type !== "operational" || current.current_stage !== "net_metering") {
      return NextResponse.json({ ok: false, error: "Advance the active project to Net Metering before commissioning." }, { status: 409 });
    }

    const [{ count: pendingTasks, error: taskCountError }, { data: taskRows, error: blockersError }] = await Promise.all([
      client.from("project_tasks").select("id", { count: "exact", head: true }).eq("project_id", id).neq("status", "done"),
      client.from("project_tasks").select("id, title, is_blocking, status").eq("project_id", id).eq("is_blocking", true).neq("status", "done").limit(20),
    ]);

    if (taskCountError || blockersError) return NextResponse.json({ ok: false, error: "Could not verify completion tasks." }, { status: 503 });
    const blockers = (taskRows ?? []).map(task => task.title);
    if (current.system_type === "on_grid" && current.nm_substatus !== "export_enabled") {
      blockers.push("Grid export activation");
    }
    if (parsed.exception_reason && scope.session?.orgRole !== "company_admin") {
      return NextResponse.json({ ok: false, error: "Only a company admin can record a commissioning exception." }, { status: 403 });
    }
    if (blockers.length && !parsed.exception_reason) return NextResponse.json({
      ok: false, error: "Complete the checks first: " + blockers.join(", "),
    }, { status: 409 });

    const pendingAmount = current.pending_inr;
    const now = new Date().toISOString();
    const update: Record<string, unknown> = {
        current_stage: "completed",
        stage_status: "done",
        status: "done",
        install_progress: 100,
        actual_completion: parsed.completion_date,
        dashboard_visible: true,
        record_type: "operational",
        next_action: pendingAmount != null && pendingAmount > 0 ? "Collect outstanding payment" : "Project completed",
        updated_at: now,
      };
    let data: Record<string, unknown> | null = null;
    let error: { message: string } | null = null;
    for (let guard = 0; guard < 3; guard++) {
      const result = await client.from("projects").update(update).eq("id", id).eq("current_stage", "net_metering").is("archived_at", null).select("*").maybeSingle();
      data = result.data as Record<string, unknown> | null;
      error = result.error;
      if (!error) break;
      const missing = /Could not find the '([^']+)' column/i.exec(error.message)?.[1];
      if (!missing || !(missing in update)) break;
      delete update[missing];
    }
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });

    if (!data) return NextResponse.json({ ok: false, error: "Project stage changed. Refresh and review again." }, { status: 409 });

    if (current.lead_id) {
      await client.from("leads").update({ status: "won" }).eq("id", current.lead_id);
    }
    if (current.organization_id) {
      await logProjectActivity({
        organizationId: current.organization_id,
        projectId: id,
        eventType: "project_completed",
        eventTitle: "Project marked complete",
        eventDescription: parsed.note?.trim() || null,
        metadata: {
          completion_date: parsed.completion_date,
          testing_confirmed: parsed.testing_confirmed,
          exception_reason: parsed.exception_reason ?? null,
          commissioning_blockers: blockers,
          reviewed_by: scope.session?.userId ?? null,
          pending_tasks: pendingTasks ?? 0,
          blocking_tasks: taskRows?.map((task) => task.title) ?? [],
          pending_amount_inr: pendingAmount,
        },
        createdById: parsed.created_by_id ?? null,
      });
    }

    invalidateLegacyActiveProjects();
    return NextResponse.json({
      ok: true,
      data,
      warnings: {
        pending_tasks: pendingTasks ?? 0,
        blocking_tasks: taskRows?.length ?? 0,
        pending_amount_inr: pendingAmount,
      },
    });
  } catch (error) {
    const message = error instanceof z.ZodError
      ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", ")
      : error instanceof Error ? error.message : "complete_failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
