import { ProposalLinkedSitePlan } from "@/components/proposals/proposal-linked-site-plan";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import type { ProjectSiteLayout } from "@/lib/site-layout";
import type { ProjectPanelLayout } from "@/lib/panel-layout";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLeadSurveyCompleteForProposal } from "@/lib/proposal-survey-gate";
import { getLeadSurveyStatus } from "@/lib/supabase";
import { mergeProposalPricingIntoPptInput } from "@/lib/proposal-pricing-merge";
import { getProposalPricingByProposalId } from "@/lib/proposal-pricing-store";
import { getProposalById, trackProposalView } from "@/lib/proposals-store";
import { isProposalBillAuditBacked } from "@/lib/proposal-bill-audit-eligibility";
import { summarizeProposalDeck } from "@/lib/proposal-ppt";
import { resolvePresetId } from "@/lib/proposal-preset-engine";
import { shouldShowPdfWatermark } from "@/lib/billing/entitlements";
import { buildProposalData } from "@/lib/proposal-data";
import { GOLDEN_PROPOSAL_PRESET_ID } from "@/lib/golden-proposal-lock";
import { getGoldenSolarWeights } from "@/lib/executive-premium-editorial/golden-solar-weights";
import { getEquipmentLibrary } from "@/lib/equipment-library-store";
import { readOrgBrandingSettings } from "@/lib/org-branding-store";
import { buildProposalEquipmentSnapshot, getProposalEquipmentBasis, proposalEquipmentSnapshotMatchesBasis } from "@/lib/proposal-equipment-snapshot";
import { ProposalWatermarkShell } from "@/components/proposals/proposal-watermark-shell";
import { ProposalRenderer } from "@/components/proposals/ProposalRenderer";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const proposal = await getProposalById(id);
  if (!proposal) return { title: "Solar Proposal" };
  const pricing = await getProposalPricingByProposalId(proposal.id);
  const merged = mergeProposalPricingIntoPptInput(proposal.ppt_input, pricing);
  const summary = summarizeProposalDeck(merged);
  const installer = (() => {
    const fromPpt =
      typeof merged.installerName === "string" ? merged.installerName.trim() : "";
    const fromDb = proposal.installer_name?.trim();
    const name =
      fromPpt ||
      (fromDb && fromDb !== "Harihar Solar" ? fromDb : summary.installer !== "Harihar Solar" ? summary.installer : "");
    return name || "Solar Proposal";
  })();
  const saving = summary?.annualSaving ?? 0;
  const isCommercial = proposal.preset_id === "commercial_executive";
  const isBankPack = proposal.preset_id === "residential_bank_loan";
  const proposalLabel = isCommercial
    ? "Commercial Solar Proposal"
    : isBankPack
      ? "Solar Project — Bank Submission"
      : "Solar Proposal";
  return {
    title: `${proposal.customer_name} — ${proposalLabel} · ${installer}`,
    description: `${isCommercial ? "Commercial" : "Personalised"} ${summary?.systemKw ?? ""} kW solar proposal · ${saving > 0 ? `₹${saving.toLocaleString("en-IN")}/yr saving · ` : ""}Net cost ₹${(summary?.netCost ?? 0).toLocaleString("en-IN")}.`,
    openGraph: {
      title: `${proposal.customer_name}${isCommercial ? " — Commercial Solar Intelligence Report" : "'s Solar Proposal"}`,
      description: `${summary?.systemKw ?? ""} kW system from ${installer}.`,
      type: "website",
    },
  };
}

export default async function PublicProposalPage({ params }: PageProps) {
  const { id } = await params;
  const proposal = await getProposalById(id);
  if (!proposal) notFound();

  const design = proposal.ppt_input?.issuedDesignRevision;
  const pricing = design ? null : await getProposalPricingByProposalId(proposal.id);
  let mergedInput = mergeProposalPricingIntoPptInput(proposal.ppt_input, pricing);
  const client = design ? createSupabaseAdmin() : null;
  let sitePlan: { site: ProjectSiteLayout; layout: ProjectPanelLayout } | null = null;
  if (design && client) {
    const layoutResult = await client.from("project_panel_layouts").select("*")
      .eq("project_id", design.projectId).eq("id", design.panelLayoutId).maybeSingle();
    const layout = layoutResult.data as ProjectPanelLayout | null;
    if (layout) {
      const siteResult = await client.from("project_site_layouts").select("*")
        .eq("project_id", design.projectId).eq("id", layout.site_layout_id).maybeSingle();
      if (siteResult.data) {
        const site = siteResult.data as ProjectSiteLayout;
        sitePlan = { site, layout };
        mergedInput = {
          ...mergedInput,
          residentialTechnicalSpecs: {
            ...mergedInput.residentialTechnicalSpecs,
            mounting: {
              ...mergedInput.residentialTechnicalSpecs?.mounting,
              siteLat: site.center_lat ?? undefined,
              actualTiltDeg: layout.tilt_deg,
              type: layout.mounting_type,
            },
          },
        };
      }
    }
  }
  const liveSummary = summarizeProposalDeck(mergedInput);

  void trackProposalView(id).catch(() => undefined);

  const rawPptInput = proposal.ppt_input as Record<string, unknown> | null | undefined;
  const siteImages = Array.isArray(rawPptInput?.siteImages)
    ? (rawPptInput?.siteImages as string[])
    : undefined;
  let installerLogoUrl =
    typeof rawPptInput?.installerLogoUrl === "string"
      ? (rawPptInput?.installerLogoUrl as string)
      : undefined;

  const installerProps = {
    name:
      (typeof mergedInput.installerName === "string" ? mergedInput.installerName.trim() : "") ||
      (proposal.installer_name?.trim() && proposal.installer_name !== "Harihar Solar"
        ? proposal.installer_name.trim()
        : liveSummary.installer !== "Harihar Solar"
          ? liveSummary.installer
          : ""),
    contact: proposal.installer_contact ?? liveSummary.contact,
    tagline: proposal.installer_tagline ?? liveSummary.tagline,
  };

  const orgId =
    typeof (proposal as { organization_id?: string | null }).organization_id === "string"
      ? (proposal as { organization_id: string }).organization_id
      : null;
  const showWatermark = await shouldShowPdfWatermark(orgId);
  const presetResolution = resolvePresetId(proposal.preset_id);
  const presetId = presetResolution.presetId;
  if (presetResolution.status !== "active") {
    console.warn("[proposal] non-active preset resolved", {
      proposalId: id,
      storedPresetId: proposal.preset_id,
      resolvedPresetId: presetId,
      status: presetResolution.status,
    });
  }

  if (presetId === GOLDEN_PROPOSAL_PRESET_ID && orgId && !installerLogoUrl?.trim()) {
    const branding = await readOrgBrandingSettings(orgId);
    if (branding.ok && branding.record?.settings.installerLogoUrl.trim()) {
      installerLogoUrl = branding.record.settings.installerLogoUrl;
      mergedInput = { ...mergedInput, installerLogoUrl };
    }
  }

  const leadId = proposal.lead_id?.trim() ? proposal.lead_id.trim() : null;
  const surveyStatus = await getLeadSurveyStatus(leadId);
  const showSurveyWorkflowSection = isLeadSurveyCompleteForProposal(surveyStatus);
  const billAuditBacked = isProposalBillAuditBacked(mergedInput);

  const snapshot = mergedInput.equipmentEngineeringSnapshot;
  if (!snapshot || (!mergedInput.issuedDesignRevision && !proposalEquipmentSnapshotMatchesBasis(snapshot, getProposalEquipmentBasis(mergedInput, liveSummary)))) {
    mergedInput = {
      ...mergedInput,
      equipmentEngineeringSnapshot: buildProposalEquipmentSnapshot(
        mergedInput, liveSummary, await getEquipmentLibrary(), proposal.generated_at
      ),
    };
  }

  const data = buildProposalData(mergedInput, liveSummary, {
    generatedAt: proposal.generated_at,
  });
  const goldenSolarWeights = presetId === GOLDEN_PROPOSAL_PRESET_ID && orgId && leadId
    ? await getGoldenSolarWeights(orgId, leadId)
    : undefined;

  return (
    <ProposalWatermarkShell enabled={showWatermark}>
      <ProposalRenderer
        presetId={presetId}
        data={data}
        pptInput={mergedInput}
        summary={liveSummary}
        proposalId={id}
        generatedAt={proposal.generated_at}
        installerLogoUrl={installerLogoUrl}
        siteImages={siteImages}
        goldenSolarWeights={goldenSolarWeights}
        showSurveyWorkflowSection={showSurveyWorkflowSection}
        billAuditBacked={billAuditBacked}
        customerName={proposal.customer_name}
        installer={installerProps}
      />
      {sitePlan && <ProposalLinkedSitePlan {...sitePlan} />}
    </ProposalWatermarkShell>
  );
}
