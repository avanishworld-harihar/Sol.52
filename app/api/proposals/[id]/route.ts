import { invalidateLegacyActiveProjects } from "@/lib/project-list-server-cache";
import { getTaskTemplatesForStage } from "@/lib/project-task-templates";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mergeProposalPricingIntoPptInput } from "@/lib/proposal-pricing-merge";
import { getProposalPricingByProposalId } from "@/lib/proposal-pricing-store";
import { proposalStatusSchema, type ProposalStatus } from "@/lib/proposal-status";
import { deleteProposal, getProposalById, updateProposalStatus } from "@/lib/proposals-store";
import { summarizeProposalDeck } from "@/lib/proposal-ppt";
import { appendApprovalEvent } from "@/lib/proposal-approval-events";
import {
  createPricingSnapshot,
  createAndAcceptSnapshot,
  getLatestSnapshot,
} from "@/lib/proposal-snapshot-store";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { denyIfCannotAccessLead } from "@/lib/auth/data-access";
import { denyIfCrossOrg, denyIfStrictUnauthenticated, resolveOrgScope } from "@/lib/auth/org-scope";
import { fetchProposalOrgId } from "@/lib/auth/resource-org";

export const dynamic = "force-dynamic";

type RouteCtx = { params: Promise<{ id: string }> };

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const patchBodySchema = z.object({
  proposal_status: proposalStatusSchema,
  separate_site_address: z.string().trim().min(5).max(300).optional(),
  expected_pricing_snapshot_id: z.string().uuid().nullable().optional(),
  /** Optional actor identifier (future auth — user email / id). */
  actor: z.string().max(200).optional(),
});

// ─── Lifecycle side-effects ───────────────────────────────────────────────────

/**
 * Called when status transitions to "sent".
 * Creates an immutable v1 pricing snapshot of the current working draft.
 * Fire-and-forget: failures log but do not block the status update.
 */
async function onProposalSent(proposalId: string, fromStatus: string, actor?: string): Promise<void> {
  try {
    const pricing = await getProposalPricingByProposalId(proposalId);
    if (!pricing) return;

    // Only create a new snapshot if one doesn't exist yet for this proposal
    // (prevents duplicate v1 on repeated sent→draft→sent cycles).
    const latest = await getLatestSnapshot(proposalId);
    const isFirstSend = !latest;

    const snap = await createPricingSnapshot(
      proposalId,
      pricing,
      isFirstSend ? "sent" : "revised",
      actor
    );

    if (snap) {
      void appendApprovalEvent(
        proposalId,
        "snapshot_created",
        {
          snapshot_id: snap.id,
          version: snap.version,
          triggered_by: snap.triggered_by,
          final_amount_inr: pricing.final_amount_inr,
          system_kw: pricing.system_kw,
        },
        actor
      );
    }

    void appendApprovalEvent(
      proposalId,
      "status_changed",
      { from_status: fromStatus, to_status: "sent" },
      actor
    );
  } catch (err) {
    console.warn("[proposals/[id] PATCH] onProposalSent side-effect:", err instanceof Error ? err.message : err);
  }
}

/**
 * Called when status transitions to "approved".
 * - Accepts (or creates + accepts) a pricing snapshot.
 * - Records the approval event.
 * - Ensures a project pipeline card exists.
 */
async function onProposalApproved(
  proposalId: string,
  fromStatus: string,
  proposal: Awaited<ReturnType<typeof getProposalById>>,
  actor?: string
): Promise<void> {
  if (!proposal) return;

  try {
    const pricing = await getProposalPricingByProposalId(proposalId);
    if (pricing) {
      // Accept the latest snapshot, or create one if none exists yet.
      const latest = await getLatestSnapshot(proposalId);
      if (latest) {
        const { acceptSnapshot } = await import("@/lib/proposal-snapshot-store");
        await acceptSnapshot(latest.id, proposalId);
        void appendApprovalEvent(
          proposalId,
          "approval_granted",
          {
            decision: "granted",
            // Reference the snapshot that was accepted.
            snapshot_id: latest.id,
          } as Record<string, unknown>,
          actor
        );
      } else {
        await createAndAcceptSnapshot(proposalId, pricing, actor);
        void appendApprovalEvent(
          proposalId,
          "approval_granted",
          { decision: "granted" } as Record<string, unknown>,
          actor
        );
      }
    }

    void appendApprovalEvent(
      proposalId,
      "status_changed",
      { from_status: fromStatus, to_status: "approved" },
      actor
    );
  } catch (err) {
    console.warn("[proposals/[id] PATCH] onProposalApproved side-effect:", err instanceof Error ? err.message : err);
  }

}

// ─── Route handlers ───────────────────────────────────────────────────────────

export async function DELETE(req: NextRequest, ctx: RouteCtx) {
  try {
    const scope = await resolveOrgScope(req);
    const deniedAuth = denyIfStrictUnauthenticated(scope);
    if (deniedAuth) return deniedAuth;

    const { id } = await ctx.params;
    if (!id || !UUID_RX.test(id.trim())) {
      return NextResponse.json({ ok: false, error: "invalid_id" }, { status: 400 });
    }
    const proposalOrg = await fetchProposalOrgId(id.trim());
    const deniedOrg = denyIfCrossOrg(proposalOrg, scope);
    if (deniedOrg) return deniedOrg;

    const proposal = await getProposalById(id.trim());
    if (!proposal) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
    const ok = await deleteProposal(proposal.id);
    if (!ok) return NextResponse.json({ ok: false, error: "delete_failed" }, { status: 503 });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "delete_failed" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest, ctx: RouteCtx) {
  try {
    const scope = await resolveOrgScope(req);
    const deniedAuth = denyIfStrictUnauthenticated(scope);
    if (deniedAuth) return deniedAuth;

    const { id } = await ctx.params;
    if (!id || !UUID_RX.test(id.trim())) {
      return NextResponse.json({ ok: false, error: "invalid_id" }, { status: 400 });
    }
    const proposalOrg = await fetchProposalOrgId(id.trim());
    const deniedOrg = denyIfCrossOrg(proposalOrg, scope);
    if (deniedOrg) return deniedOrg;

    const raw = await req.json();
    const body = patchBodySchema.parse(raw);
    const proposal = await getProposalById(id.trim());
    if (!proposal) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });

    const fromStatus = proposal.proposal_status ?? "draft";
    const toStatus: ProposalStatus = body.proposal_status;

    if (toStatus === "sent" && fromStatus !== "draft" && fromStatus !== "sent") {
      return NextResponse.json(
        { ok: true, proposal_status: fromStatus },
        { status: 200 }
      );
    }

    const actor = body.actor;

    let acceptedProjectId: string | null = null;
    if (toStatus === "approved" && proposal.lead_id) {
      const denied = await denyIfCannotAccessLead(proposal.lead_id, scope);
      if (denied) return denied;
      const admin = createSupabaseAdmin();
      if (!admin || !scope.organizationId) return NextResponse.json({ ok: false, error: "Order handoff unavailable." }, { status: 503 });
      const pricing = await getProposalPricingByProposalId(proposal.id);
      const snapshot = await getLatestSnapshot(proposal.id);
      if (body.expected_pricing_snapshot_id !== undefined && body.expected_pricing_snapshot_id !== (snapshot?.id ?? null)) {
        return NextResponse.json({ ok: false, error: "Proposal pricing changed. Reopen the order and review the new revision." }, { status: 409 });
      }
      const orderArgs = {
        p_proposal: proposal.id, p_lead: proposal.lead_id, p_org: scope.organizationId,
        p_capacity: proposal.ppt_input?.systemKw ? String(proposal.ppt_input.systemKw) + " kW" : null,
        p_amount: snapshot?.snapshot_data.final_amount_inr ?? pricing?.final_amount_inr ?? null,
        p_design: proposal.ppt_input?.issuedDesignRevision ?? null,
        p_site: body.separate_site_address ?? proposal.location ?? null,
      };
      let { data, error } = await admin.rpc("accept_project_site_order", { ...orderArgs,
        p_new_site: Boolean(body.separate_site_address), p_survey_tasks: getTaskTemplatesForStage("survey"),
      });
      if (error?.code === "PGRST202" && !body.separate_site_address) {
        ({ data, error } = await admin.rpc("accept_project_order", orderArgs));
      }
      if (error?.code === "PGRST202") return NextResponse.json({ ok: false, error: "Separate site orders require database migration 109." }, { status: 503 });
      if (error) return NextResponse.json({ ok: false, error: error.code === "P0001" ? error.message : "Could not confirm the project order." }, { status: error.code === "P0001" ? 409 : 503 });
      invalidateLegacyActiveProjects();
      acceptedProjectId = data;
    }

    const ok = acceptedProjectId || await updateProposalStatus(proposal.id, toStatus);
    if (!ok) return NextResponse.json({ ok: false, error: "update_failed" }, { status: 503 });

    // Lifecycle side-effects — fire-and-forget, never block response.
    let projectId: string | null = null;

    if (toStatus === "sent" && fromStatus !== "sent") {
      void onProposalSent(proposal.id, fromStatus, actor);
    } else if (toStatus === "approved") {
      if (fromStatus !== "approved" || !proposal.accepted_snapshot_id) {
        await onProposalApproved(proposal.id, fromStatus, proposal, actor);
      }
      projectId = acceptedProjectId;
    } else if (toStatus !== fromStatus) {
      // Record all other status transitions as events.
      void appendApprovalEvent(
        proposal.id,
        "status_changed",
        { from_status: fromStatus, to_status: toStatus },
        actor
      );
    }

    return NextResponse.json(
      { ok: true, proposal_status: toStatus, projectId },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")
        : error instanceof Error
          ? error.message
          : "patch_failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function GET(_req: NextRequest, ctx: RouteCtx) {
  try {
    const { id } = await ctx.params;
    if (!id) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });
    const proposal = await getProposalById(id);
    if (!proposal) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });

    const pricing = await getProposalPricingByProposalId(proposal.id);
    const mergedInput = mergeProposalPricingIntoPptInput(proposal.ppt_input, pricing);
    const liveSummary = summarizeProposalDeck(mergedInput);

    return NextResponse.json(
      {
        ok: true,
        id: proposal.id,
        leadId: proposal.lead_id,
        customerName: proposal.customer_name,
        generatedAt: proposal.generated_at,
        presetId: proposal.preset_id ?? "residential_smart",
        acceptedSnapshotId: proposal.accepted_snapshot_id ?? null,
        installer: {
          name: proposal.installer_name,
          contact: proposal.installer_contact,
          tagline: proposal.installer_tagline,
        },
        viewCount: proposal.view_count,
        summary: liveSummary,
        pptInput: mergedInput,
        pricing,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "fetch_failed" },
      { status: 500 }
    );
  }
}
