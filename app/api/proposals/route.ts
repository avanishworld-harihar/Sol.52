import { authorizeProjectRequest } from "@/lib/auth/data-access";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import type { ProjectPanelLayout } from "@/lib/panel-layout";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchMpAuditOverridesByRef } from "@/lib/mp-bill-audit-fetch";
import { defaultProposalPricingFromDeck, mergeProposalPricingIntoPptInput } from "@/lib/proposal-pricing-merge";
import { ensureProposalPricingRow, getProposalPricingByProposalId } from "@/lib/proposal-pricing-store";
import { persistProposalDeckAfterPricingChange } from "@/lib/proposal-pricing-sync";
import { summarizeProposalDeck, type PremiumProposalPptInput } from "@/lib/proposal-ppt";
import { freezeProposalQuote } from "@/lib/freeze-proposal-quote";
import { PROPOSAL_PRESET_IDS } from "@/lib/proposal-preset-engine";
import { resolveDefaultOrgId } from "@/lib/project-store";
import { denyIfStrictUnauthenticated, resolveOrgScope } from "@/lib/auth/org-scope";
import {
  assertCanCreateProposal,
  extractTrialIdentityFromRequest,
  isBillingEntitlementError,
  recordProposalCreated,
} from "@/lib/billing";
import { proposalExtrasShape } from "@/lib/proposal-extras-schema";
import { normalizeSalesPremiumStyle } from "@/lib/sales-premium-styles";
import { bumpLeadStatus, upsertPipelineProject } from "@/lib/supabase";
import { appendActivityEvent } from "@/lib/followup-store";
import { createProposal, listRecentProposals } from "@/lib/proposals-store";
import type { MonthlyUnits } from "@/lib/types";
import { getEquipmentLibrary } from "@/lib/equipment-library-store";
import { buildProposalEquipmentSnapshot } from "@/lib/proposal-equipment-snapshot";

const SITE_SURVEY_NEXT_ACTION = "Site survey pending";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const monthsSchema = z.object({
  jan: z.number(), feb: z.number(), mar: z.number(), apr: z.number(),
  may: z.number(), jun: z.number(), jul: z.number(), aug: z.number(),
  sep: z.number(), oct: z.number(), nov: z.number(), dec: z.number()
});

const monthBillActualsSchema = z.object({
  jan: z.number().min(0).optional(), feb: z.number().min(0).optional(),
  mar: z.number().min(0).optional(), apr: z.number().min(0).optional(),
  may: z.number().min(0).optional(), jun: z.number().min(0).optional(),
  jul: z.number().min(0).optional(), aug: z.number().min(0).optional(),
  sep: z.number().min(0).optional(), oct: z.number().min(0).optional(),
  nov: z.number().min(0).optional(), dec: z.number().min(0).optional()
}).optional();

const monthlyAuditOverrideEntry = z.object({
  netPayableInr: z.number().min(0),
  energyInr: z.number().min(0).optional(),
  fixedInr: z.number().min(0).optional(),
  fppasInr: z.number().optional(),
  electricityDutyInr: z.number().optional(),
  units: z.number().min(0).optional(),
  pfSurchargeInr: z.number().min(0).optional()
});

const monthlyAuditOverridesSchema = z.object({
  jan: monthlyAuditOverrideEntry.optional(), feb: monthlyAuditOverrideEntry.optional(),
  mar: monthlyAuditOverrideEntry.optional(), apr: monthlyAuditOverrideEntry.optional(),
  may: monthlyAuditOverrideEntry.optional(), jun: monthlyAuditOverrideEntry.optional(),
  jul: monthlyAuditOverrideEntry.optional(), aug: monthlyAuditOverrideEntry.optional(),
  sep: monthlyAuditOverrideEntry.optional(), oct: monthlyAuditOverrideEntry.optional(),
  nov: monthlyAuditOverrideEntry.optional(), dec: monthlyAuditOverrideEntry.optional()
}).optional();

const bodySchema = z.object({
  designProjectId: z.string().uuid().optional(),
  panelLayoutRevisionId: z.string().uuid().optional(),
  customerName: z.string().min(1).max(120),
  location: z.string().max(160).default(""),
  systemKw: z.number().min(0).max(10000),
  yearlyBill: z.number().min(0),
  afterSolar: z.number().min(0),
  saving: z.number().min(0),
  paybackYears: z.number().min(0).max(50),
  monthlyUnits: monthsSchema,
  state: z.string().max(100).optional(),
  discom: z.string().max(160).optional(),
  connectionType: z.string().max(120).optional(),
  tariffCategory: z.string().max(120).optional(),
  connectedLoadKw: z.number().min(0).max(10000).optional(),
  purposeOfSupply: z.string().max(200).optional(),
  contractDemandKva: z.number().min(0).max(20000).optional(),
  billEnergyChargesInr: z.number().min(0).max(50000000).optional(),
  billElectricityDutyInr: z.number().min(-50000000).max(50000000).optional(),
  billFppasInr: z.number().min(-50000000).max(50000000).optional(),
  billFixedChargeInr: z.number().min(0).max(50000000).optional(),
  referenceBillUnits: z.number().min(0).max(2_000_000).optional(),
  areaProfile: z.enum(["urban", "rural"]).optional(),
  billMonth: z.string().max(40).optional(),
  currentMonthBillAmountInr: z.number().min(0).max(100000000).nullable().optional(),
  monthlyBillActuals: monthBillActualsSchema,
  monthlyAuditOverrides: monthlyAuditOverridesSchema,
  agjyClaimed: z.boolean().optional(),
  clientRef: z.string().max(120).optional(),
  leadId: z.string().max(120).optional(),
  consumerId: z.string().max(120).optional(),
  useMpAudits: z.boolean().optional(),
  grossSystemCostInr: z.number().min(0).max(500000000).optional(),
  pmSuryaGharSubsidyInr: z.number().min(0).max(500000).optional(),
  netCostInr: z.number().min(0).max(500000000).optional(),
  dataSource: z.enum(["bill", "requirement"]).optional(),
  /** Proposal OS preset — all registered residential + commercial presets. */
  presetId: z.enum(PROPOSAL_PRESET_IDS).optional(),
  panelBrand: z.enum(["Adani", "Waaree", "JSW", "Tata", "Vikram", "RenewSys"]).optional(),
  installerName: z.string().max(120).optional(),
  installerTagline: z.string().max(160).optional(),
  installerContact: z.string().max(220).optional(),
  verifiedPhone: z.string().max(20).optional(),
  verifiedEmail: z.string().max(120).optional(),
  deviceFingerprint: z.string().max(200).optional(),
  ...proposalExtrasShape
});

function looksLikeMp(state?: string, discom?: string): boolean {
  return /madhya pradesh|mppkv|mppgvv|mpmkvv|mppakvv|mpcz|mpez|mpwz/i.test(`${state ?? ""} ${discom ?? ""}`);
}

export async function GET(req: NextRequest) {
  try {
    const scope = await resolveOrgScope(req);
    const denied = denyIfStrictUnauthenticated(scope);
    if (denied) return denied;
    const firstPage = req.nextUrl.searchParams.get("view") === "recent";
    const pageSize = 40;
    const data = await listRecentProposals(firstPage ? pageSize + 1 : 500, {
      organizationId: scope.organizationId,
      includeNullOrg: scope.includeUnscopedRows,
    });
    return NextResponse.json({
      ok: true,
      data: firstPage ? data.slice(0, pageSize) : data,
      ...(firstPage ? { hasMore: data.length > pageSize } : {}),
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const message = e instanceof Error ? e.message : "list_failed";
    return NextResponse.json({ ok: false, error: message, data: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const payload = bodySchema.parse(await req.json());

    // Auto-pull MP audits when applicable.
    let auditOverrides: PremiumProposalPptInput["monthlyAuditOverrides"] = payload.monthlyAuditOverrides;
    const wantsMpAudits = payload.useMpAudits !== false && looksLikeMp(payload.state, payload.discom);
    if (wantsMpAudits && (payload.clientRef || payload.leadId || payload.consumerId)) {
      try {
        const fetched = await fetchMpAuditOverridesByRef({
          clientRef: payload.clientRef ?? null,
          leadId: payload.leadId ?? null,
          consumerId: payload.consumerId ?? null,
          withinDays: 540
        });
        // Caller-supplied overrides come from currently uploaded PDFs and are fresher than DB rows.
        auditOverrides = { ...fetched.overrides, ...(auditOverrides ?? {}) };
      } catch (e) {
        console.warn("[proposals POST] mp_bill_audits fetch failed:", e);
      }
    }

    const { salesPremiumStyle: rawSalesPremiumStyle, designProjectId, panelLayoutRevisionId, ...proposalFields } = payload;

    const basePptInput: PremiumProposalPptInput = {
      ...proposalFields,
      monthlyUnits: payload.monthlyUnits as MonthlyUnits,
      monthlyAuditOverrides: auditOverrides,
      ...(rawSalesPremiumStyle
        ? { salesPremiumStyle: normalizeSalesPremiumStyle(rawSalesPremiumStyle) }
        : {}),
    };
    const summary = summarizeProposalDeck(basePptInput);
    let issuedDesignRevision: PremiumProposalPptInput["issuedDesignRevision"];
    let savedDesign: ProjectPanelLayout | undefined;
    if (designProjectId || panelLayoutRevisionId) {
      if (!designProjectId || !panelLayoutRevisionId || !payload.leadId) {
        return NextResponse.json({ ok: false, error: "Customer and saved design revision are required." }, { status: 400 });
      }
      const denied = await authorizeProjectRequest(req, designProjectId);
      if (denied) return denied;
      const client = createSupabaseAdmin();
      if (!client) return NextResponse.json({ ok: false, error: "Design storage unavailable." }, { status: 503 });
      const [projectResult, layoutResult] = await Promise.all([
        client.from("projects").select("lead_id, design_customer_id").eq("id", designProjectId).maybeSingle(),
        client.from("project_panel_layouts").select("*").eq("project_id", designProjectId).eq("is_current", true).maybeSingle(),
      ]);
      if ((projectResult.data?.lead_id ?? projectResult.data?.design_customer_id) !== payload.leadId) {
        return NextResponse.json({ ok: false, error: "Design is not linked to this customer." }, { status: 403 });
      }
      savedDesign = layoutResult.data as ProjectPanelLayout | undefined;
      if (savedDesign?.id !== panelLayoutRevisionId || !savedDesign.engineering_snapshot) {
        return NextResponse.json({ ok: false, error: "The design changed or needs engineering review. Refresh this draft." }, { status: 409 });
      }
      const selection = basePptInput.residentialConfig?.equipmentSelection;
      if (selection?.moduleCatalogId !== savedDesign.engineering_snapshot.module.id ||
          selection?.inverterCatalogId !== savedDesign.engineering_snapshot.inverter.id ||
          summary.panels !== savedDesign.panel_count || summary.panelWatt !== savedDesign.panel_spec.wattage ||
          Math.abs((summary.inverterKw ?? summary.systemKw) - savedDesign.engineering_snapshot.inverter.ratedAcKw) > 0.001) {
        return NextResponse.json({ ok: false, error: "Proposal equipment no longer matches the design revision." }, { status: 409 });
      }
      issuedDesignRevision = { projectId: designProjectId, panelLayoutId: savedDesign.id, version: savedDesign.version_number };
    }
    const equipmentEngineeringSnapshot = savedDesign?.engineering_snapshot ??
      buildProposalEquipmentSnapshot(basePptInput, summary, await getEquipmentLibrary());
    if (equipmentEngineeringSnapshot.status === "invalid") {
      return NextResponse.json(
        {
          ok: false,
          error: "Selected module and inverter combination is electrically invalid.",
          code: "equipment_engineering_invalid",
          details: {
            errors: equipmentEngineeringSnapshot.errors,
            warnings: equipmentEngineeringSnapshot.warnings,
            module: `${equipmentEngineeringSnapshot.module.manufacturer} ${equipmentEngineeringSnapshot.module.model}`,
            inverter: `${equipmentEngineeringSnapshot.inverter.manufacturer} ${equipmentEngineeringSnapshot.inverter.model}`,
          },
        },
        { status: 422 }
      );
    }
    const pptInput: PremiumProposalPptInput = {
      ...basePptInput,
      equipmentEngineeringSnapshot,
      issuedDesignRevision,
    };

    const scope = await resolveOrgScope(req);
    const denied = denyIfStrictUnauthenticated(scope);
    if (denied) return denied;

    const orgId = scope.organizationId ?? (await resolveDefaultOrgId());
    const identity = extractTrialIdentityFromRequest(req, {
      verifiedPhone: payload.verifiedPhone,
      verifiedEmail: payload.verifiedEmail,
      deviceFingerprint: payload.deviceFingerprint,
    });

    let billingSub = null;
    try {
      billingSub = await assertCanCreateProposal({
        organizationId: orgId ?? "",
        presetId: payload.presetId ?? "residential_zenith",
        salesPremiumStyle: payload.salesPremiumStyle,
        galleryKey: payload.galleryThemeKey,
        identity,
      });
    } catch (billingErr) {
      if (isBillingEntitlementError(billingErr)) {
        return NextResponse.json(
          {
            ok: false,
            error: billingErr.message,
            code: billingErr.code,
            details: billingErr.details ?? null,
          },
          { status: billingErr.code === "billing_unavailable" ? 503 : 402 }
        );
      }
      throw billingErr;
    }

    const created = await createProposal({
      pptInput,
      summary,
      clientRef: payload.clientRef ?? null,
      leadId: payload.leadId ?? null,
      consumerId: payload.consumerId ?? null,
      presetId: payload.presetId ?? "residential_zenith",
      organizationId: orgId,
    });

    if (created && orgId && billingSub) {
      await recordProposalCreated(orgId, billingSub);
    }

    if (!created) {
      // Supabase unavailable — return ephemeral summary so the dashboard can
      // still preview, just no shareable link.
      return NextResponse.json(
        {
          ok: false,
          persisted: false,
          summary,
          id: null,
          shareUrl: null,
          error:
            payload.presetId === "commercial_ht"
              ? "HT proposal could not be saved. Apply migration 067_add_commercial_ht_preset.sql in Supabase, then retry."
              : payload.presetId === "commercial_executive"
                ? "Commercial proposal could not be saved. Apply migration 065_restore_commercial_executive_preset.sql in Supabase, then retry."
                : "Proposal could not be saved to the database.",
          equipmentEngineering: {
            status: equipmentEngineeringSnapshot.status,
            warnings: equipmentEngineeringSnapshot.warnings,
          },
        },
        { status: 503 }
      );
    }

    let responseSummary = summary;
    try {
      await ensureProposalPricingRow(
        defaultProposalPricingFromDeck(created.id, pptInput, summary, {
          presetId: payload.presetId ?? "residential_zenith",
        })
      );
      await persistProposalDeckAfterPricingChange(created.id);
      const pr = await getProposalPricingByProposalId(created.id);
      if (pr) {
        responseSummary = summarizeProposalDeck(mergeProposalPricingIntoPptInput(pptInput, pr));
      }
      void freezeProposalQuote(created.id, "manual").catch((err) => {
        console.warn("[proposals POST] quote freeze:", err);
      });
    } catch (err) {
      console.warn("[proposals POST] proposal_pricing seed / sync:", err);
    }

    /**
     * Server-owned auto-conversion (Sol.52 spec): when a web proposal is
     * generated for a real CRM lead, the lead automatically transitions to
     * `proposal-sent` and a hidden pipeline row is ensured for Design Studio
     * (visible on /projects only after CRM Won).
     *
     * Best-effort: a failure here must NOT block returning the proposal to
     * the caller (the share link is the user-facing artifact).
     */
    let projectId: string | null = issuedDesignRevision?.projectId ?? null;
    if (payload.leadId) {
      const detail = payload.location?.trim() || null;
      try {
        if (!issuedDesignRevision) {
          const project = await upsertPipelineProject({
            lead_id: payload.leadId,
            official_name: payload.customerName,
            capacity_kw: `${payload.systemKw} kW`,
            contract_amount_inr:
              payload.netCostInr ??
              payload.grossSystemCostInr ??
              null,
            detail: detail ?? undefined,
            status: "pending",
            install_progress: 10,
            next_action: SITE_SURVEY_NEXT_ACTION,
            dashboard_visible: false,
            record_type: "draft",
            project_origin: "proposal",
          });
          if (project && typeof project["id"] === "string") {
            projectId = project["id"] as string;
          }
        }
      } catch (err) {
        console.warn("[proposals POST] pipeline upsert failed:", err);
      }
      try {
        await bumpLeadStatus(payload.leadId, "proposal-sent");
      } catch (err) {
        console.warn("[proposals POST] bumpLeadStatus failed:", err);
      }
      void appendActivityEvent({
        leadId: payload.leadId,
        eventType: "proposal_created",
        meta: {
          proposalId: created.id,
          customerName: payload.customerName,
          systemKw: payload.systemKw,
          projectId,
        },
      });
    }

    const origin = req.headers.get("origin") || `${req.nextUrl.protocol}//${req.nextUrl.host}`;
    const shareUrl = `${origin}/proposal/${created.id}`;

    return NextResponse.json(
      {
        ok: true,
        persisted: true,
        id: created.id,
        shareToken: created.share_token,
        customerName: created.customer_name,
        generatedAt: created.generated_at,
        presetId: payload.presetId ?? "residential_zenith",
        shareUrl,
        summary: responseSummary,
        projectId,
        leadStatus: payload.leadId ? "proposal-sent" : null,
        equipmentEngineering: {
          status: equipmentEngineeringSnapshot.status,
          warnings: equipmentEngineeringSnapshot.warnings,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const message = error instanceof z.ZodError
      ? error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")
      : error instanceof Error ? error.message : "Could not create proposal";
    const isPresetConstraint = /065_restore_commercial|proposals_preset_id_check|does not allow this proposal preset/i.test(
      message
    );
    return NextResponse.json(
      { ok: false, error: message, code: isPresetConstraint ? "preset_not_allowed" : undefined },
      { status: isPresetConstraint ? 409 : 400 }
    );
  }
}
