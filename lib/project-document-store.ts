/**
 * Sol.52 — Project Documents store (SERVER-ONLY). v2 asset tables only.
 */

import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { supabase } from "@/lib/supabase";
import { createProjectDocumentSignedUrl } from "@/lib/project-document-upload";
import { createProposalAssetSignedUrl } from "@/lib/proposal-asset-upload";
import type { ProjectDocumentCategory } from "@/lib/project-document-types";
import type { ProjectRow } from "@/lib/project-store";
import {
  getProjectAssetById,
  archiveProjectAsset,
  projectAssetToLegacyDocumentRow,
} from "@/lib/project-asset-store";
import { listLinkedCustomerAssetsForProject } from "@/lib/asset-link-store";
import { archiveCustomerAsset, getCustomerAssetById } from "@/lib/customer-asset-store";
import { archiveProposalAsset, getProposalAssetById } from "@/lib/proposal-asset-store";
import {
  documentCategoryDbToProjectDocCategory,
  projectDocCategoryToProjectAssetCategory,
} from "@/lib/document-category-registry";
import type { DocumentOwner } from "@/lib/document-category-registry";
import { formatHubCategoryNotes, parseHubCategoryNotes, unifiedRowHubCategory, countByHubCategoryFromUnifiedRows } from "@/lib/documents-hub-ui-categories";
import { listUnifiedProjectDocuments } from "@/lib/unified-documents-store";
import type { UnifiedDocumentRow } from "@/lib/unified-documents-types";

function db() {
  return createSupabaseAdmin() ?? supabase;
}

export interface ProjectDocumentRow {
  id: string;
  organization_id: string;
  project_id: string;
  doc_category: string;
  stage_at_upload: string;
  storage_path: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_id: string | null;
  notes: string | null;
  verified_at?: string | null;
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  archived_at: string | null;
  created_at: string;
}

export type ProjectDocumentWithUrl = ProjectDocumentRow & {
  download_url: string | null;
  owner?: DocumentOwner;
  category_label?: string;
  source?: string;
};

export type ProjectDocumentSummary = {
  total: number;
  by_category: Record<string, number>;
  by_owner?: Record<string, number>;
};

function unifiedRowToProjectDocument(
  row: UnifiedDocumentRow,
  projectId: string,
  orgId: string
): ProjectDocumentWithUrl {
  const docCategory =
    unifiedRowHubCategory(row);
  return {
    id: row.id,
    organization_id: orgId,
    project_id: row.project_id ?? projectId,
    doc_category: docCategory,
    stage_at_upload: "survey",
    storage_path: "",
    filename: row.filename,
    mime_type: row.mime_type ?? "application/octet-stream",
    size_bytes: row.size_bytes,
    uploaded_by_id: null,
    notes: row.notes ?? null,
    verified_at: row.verified_at ?? null,
    linked_entity_type: row.source,
    linked_entity_id: row.proposal_id,
    archived_at: null,
    created_at: row.uploaded_at,
    download_url: row.download_url,
    owner: row.owner,
    category_label: row.category_label,
    source: row.source,
  };
}

export async function getProjectOrgContext(
  projectId: string
): Promise<
  | {
      ok: true;
      project: Pick<
        ProjectRow,
        | "id"
        | "organization_id"
        | "current_stage"
        | "assigned_manager_id"
        | "assigned_tech_id"
        | "lead_id"
        | "design_customer_id"
      >;
    }
  | { ok: false; error: string }
> {
  const client = db();
  if (!client) return { ok: false, error: "db_unavailable" };

  const { data, error } = await client
    .from("projects")
    .select(
      "id, organization_id, current_stage, assigned_manager_id, assigned_tech_id, lead_id, design_customer_id"
    )
    .eq("id", projectId)
    .maybeSingle();

  if (error || !data) return { ok: false, error: "project_not_found" };
  const orgId = (data as { organization_id: string | null }).organization_id;
  if (!orgId) return { ok: false, error: "project_not_found_or_no_org" };

  return {
    ok: true,
    project: data as Pick<
      ProjectRow,
      | "id"
      | "organization_id"
      | "current_stage"
      | "assigned_manager_id"
      | "assigned_tech_id"
      | "lead_id"
      | "design_customer_id"
    >,
  };
}

export async function listProjectDocuments(
  projectId: string,
  opts?: {
    category?: ProjectDocumentCategory | null;
    stage?: string | null;
    includeArchived?: boolean;
    withUrls?: boolean;
    owner?: DocumentOwner | null;
    q?: string | null;
  }
): Promise<ProjectDocumentRow[] | ProjectDocumentWithUrl[]> {
  void opts?.includeArchived;
  const ctx = await getProjectOrgContext(projectId);
  const orgId = ctx.ok ? ctx.project.organization_id! : "";
  const { items } = await listUnifiedProjectDocuments(projectId, {
    owner: opts?.owner ?? null,
    q: opts?.q ?? undefined,
  }, opts?.withUrls ?? true);
  let mapped = items.filter(row => !opts?.category || unifiedRowHubCategory(row) === opts.category).map((row) => unifiedRowToProjectDocument(row, projectId, orgId));
  if (opts?.stage) {
    mapped = mapped.filter((r) => r.stage_at_upload === opts.stage);
  }
  return mapped;
}

export async function getProjectDocumentSummary(
  projectId: string
): Promise<ProjectDocumentSummary> {
  const { items, summary } = await listUnifiedProjectDocuments(projectId, {}, false);
  const { all: total, ...by_category } = countByHubCategoryFromUnifiedRows(items);
  return {
    total,
    by_category,
    by_owner: summary.by_owner,
  };
}

export async function getProjectDocumentById(
  projectId: string,
  documentId: string,
  withUrl = true
): Promise<ProjectDocumentWithUrl | null> {
  const client = db();
  if (!client) return null;

  const ctx = await getProjectOrgContext(projectId);
  const leadId =
    ctx.ok ? ctx.project.lead_id ?? ctx.project.design_customer_id ?? null : null;
  const orgId = ctx.ok ? ctx.project.organization_id! : "";

  const asset = await getProjectAssetById(projectId, documentId);
  if (asset) {
    const row = projectAssetToLegacyDocumentRow(asset) as unknown as ProjectDocumentRow;
    if (!withUrl) return { ...row, download_url: null, owner: "project", source: "project_assets" };
    const signed = await createProjectDocumentSignedUrl(row.storage_path);
    return {
      ...row,
      download_url: signed.ok ? signed.url : null,
      owner: "project",
      source: "project_assets",
    };
  }

  const customerAsset = await getCustomerAssetById(documentId);
  if (customerAsset && leadId && customerAsset.customer_id === leadId) {
    const docCategory =
      documentCategoryDbToProjectDocCategory(customerAsset.category) ?? customerAsset.category;
    const row: ProjectDocumentRow = {
      id: customerAsset.id,
      organization_id: customerAsset.organization_id,
      project_id: projectId,
      doc_category: docCategory,
      stage_at_upload: "survey",
      storage_path: customerAsset.storage_path,
      filename: customerAsset.filename,
      mime_type: customerAsset.mime_type,
      size_bytes: customerAsset.size_bytes,
      uploaded_by_id: customerAsset.uploaded_by_id,
      notes: customerAsset.notes,
      linked_entity_type: "customer_assets",
      linked_entity_id: null,
      archived_at: null,
      created_at: customerAsset.created_at,
    };
    if (!withUrl) {
      return { ...row, download_url: null, owner: "customer", source: "customer_assets" };
    }
    let url: string | null = null;
    if (customerAsset.storage_path.startsWith("http")) {
      url = customerAsset.storage_path;
    } else if (customerAsset.storage_path) {
      const bucket = customerAsset.storage_bucket || "customer-files";
      const { data: signed } = await client.storage
        .from(bucket)
        .createSignedUrl(customerAsset.storage_path, 3600);
      url = signed?.signedUrl ?? null;
    }
    return {
      ...row,
      download_url: url,
      owner: "customer",
      source: "customer_assets",
    };
  }

  const proposalAsset = await getProposalAssetById(documentId);
  if (proposalAsset && leadId && proposalAsset.customer_id === leadId) {
    const docCategory =
      documentCategoryDbToProjectDocCategory(proposalAsset.category) ?? "other";
    const row: ProjectDocumentRow = {
      id: proposalAsset.id,
      organization_id: proposalAsset.organization_id,
      project_id: projectId,
      doc_category: docCategory,
      stage_at_upload: "survey",
      storage_path: proposalAsset.storage_path,
      filename: proposalAsset.filename,
      mime_type: proposalAsset.mime_type,
      size_bytes: proposalAsset.size_bytes,
      uploaded_by_id: null,
      notes: null,
      linked_entity_type: "proposal_assets",
      linked_entity_id: proposalAsset.proposal_id,
      archived_at: null,
      created_at: proposalAsset.created_at,
    };
    if (!withUrl) {
      return { ...row, download_url: null, owner: "proposal", source: "proposal_assets" };
    }
    const signed = await createProposalAssetSignedUrl(proposalAsset.storage_path);
    return {
      ...row,
      download_url: signed.ok ? signed.url : null,
      owner: "proposal",
      source: "proposal_assets",
    };
  }

  const linked = await listLinkedCustomerAssetsForProject(projectId);
  const hit = linked.find((x) => x.asset.id === documentId);
  if (hit) {
    const row: ProjectDocumentRow = {
      id: hit.asset.id,
      organization_id: hit.link.organization_id,
      project_id: projectId,
      doc_category:
        documentCategoryDbToProjectDocCategory(hit.asset.category) ?? hit.asset.category,
      stage_at_upload: "survey",
      storage_path: hit.asset.storage_path,
      filename: hit.asset.filename,
      mime_type: hit.asset.mime_type,
      size_bytes: hit.asset.size_bytes,
      uploaded_by_id: hit.asset.uploaded_by_id,
      notes: hit.asset.notes,
      linked_entity_type: "asset_link",
      linked_entity_id: hit.link.id,
      archived_at: null,
      created_at: hit.asset.created_at,
    };
    if (!withUrl) return { ...row, download_url: null, owner: "customer", source: "customer_assets" };
    let url: string | null = null;
    if (hit.asset.storage_path && !hit.asset.storage_path.startsWith("http")) {
      const bucket = hit.asset.storage_bucket || "customer-files";
      const { data: signed } = await client.storage
        .from(bucket)
        .createSignedUrl(hit.asset.storage_path, 3600);
      url = signed?.signedUrl ?? null;
    }
    return { ...row, download_url: url, owner: "customer", source: "customer_assets" };
  }

  if (leadId && orgId) {
    const { items } = await listUnifiedProjectDocuments(projectId);
    const hitRow = items.find((r) => r.id === documentId);
    if (hitRow) {
      return unifiedRowToProjectDocument(hitRow, projectId, orgId);
    }
  }

  return null;
}

export async function updateProjectDocumentMeta(
  projectId: string,
  documentId: string,
  patch: {
    doc_category?: ProjectDocumentCategory;
    notes?: string | null;
    verified?: boolean;
    verifiedBy?: string;
  }
): Promise<ProjectDocumentRow | null> {
  const client = db();
  const asset = await getProjectAssetById(projectId, documentId);
  if (!client || !asset || asset.archived_at) return null;
  const currentCategory = parseHubCategoryNotes(asset.notes) ?? asset.category;
  const category = patch.doc_category ?? currentCategory;
  const storageCategory = projectDocCategoryToProjectAssetCategory(category);
  if (!storageCategory) throw new Error("Choose a project document category.");
  const existingNotes = asset.notes?.replace(/^\[hub_category:[a-z_]+\]\s*/, "") ?? "";
  const notes = [formatHubCategoryNotes(category as ProjectDocumentCategory), patch.notes === undefined ? existingNotes : patch.notes]
    .filter(Boolean).join(" ");
  const { data, error } = await client.from("project_assets").update({ category: storageCategory, notes,
    ...(patch.verified !== undefined || category !== currentCategory ? {
      verified_at: patch.verified ? new Date().toISOString() : null,
      verified_by_user_id: patch.verified ? patch.verifiedBy : null,
    } : {}),
  })
    .eq("id", documentId).eq("project_id", projectId).is("archived_at", null).select("*").maybeSingle();
  if (error) throw new Error("Could not save document details.");
  return data ? projectAssetToLegacyDocumentRow(data) as unknown as ProjectDocumentRow : null;
}

export async function archiveProjectDocument(
  projectId: string,
  documentId: string
): Promise<ProjectDocumentRow | null> {
  const asset = await getProjectAssetById(projectId, documentId);
  if (asset) {
    const ok = await archiveProjectAsset(documentId);
    if (!ok) return null;
    return { ...asset, archived_at: new Date().toISOString() } as unknown as ProjectDocumentRow;
  }

  const customerAsset = await getCustomerAssetById(documentId);
  if (customerAsset) {
    const ctx = await getProjectOrgContext(projectId);
    const leadId =
      ctx.ok ? ctx.project.lead_id ?? ctx.project.design_customer_id ?? null : null;
    if (leadId && customerAsset.customer_id === leadId) {
      const ok = await archiveCustomerAsset(documentId);
      if (!ok) return null;
      return {
        id: customerAsset.id,
        organization_id: customerAsset.organization_id,
        project_id: projectId,
        doc_category:
          documentCategoryDbToProjectDocCategory(customerAsset.category) ??
          customerAsset.category,
        stage_at_upload: "survey",
        storage_path: customerAsset.storage_path,
        filename: customerAsset.filename,
        mime_type: customerAsset.mime_type,
        size_bytes: customerAsset.size_bytes,
        uploaded_by_id: customerAsset.uploaded_by_id,
        notes: customerAsset.notes,
        linked_entity_type: "customer_assets",
        linked_entity_id: null,
        archived_at: new Date().toISOString(),
        created_at: customerAsset.created_at,
      };
    }
  }

  const proposalAsset = await getProposalAssetById(documentId);
  if (proposalAsset) {
    const ctx = await getProjectOrgContext(projectId);
    const leadId =
      ctx.ok ? ctx.project.lead_id ?? ctx.project.design_customer_id ?? null : null;
    if (leadId && proposalAsset.customer_id === leadId) {
      const ok = await archiveProposalAsset(documentId);
      if (!ok) return null;
      return {
        id: proposalAsset.id,
        organization_id: proposalAsset.organization_id,
        project_id: projectId,
        doc_category:
          documentCategoryDbToProjectDocCategory(proposalAsset.category) ?? "other",
        stage_at_upload: "survey",
        storage_path: proposalAsset.storage_path,
        filename: proposalAsset.filename,
        mime_type: proposalAsset.mime_type,
        size_bytes: proposalAsset.size_bytes,
        uploaded_by_id: null,
        notes: null,
        linked_entity_type: "proposal_assets",
        linked_entity_id: proposalAsset.proposal_id,
        archived_at: new Date().toISOString(),
        created_at: proposalAsset.created_at,
      };
    }
  }

  const linked = await listLinkedCustomerAssetsForProject(projectId);
  const hit = linked.find((x) => x.asset.id === documentId);
  if (hit) {
    const ok = await archiveCustomerAsset(documentId);
    if (!ok) return null;
    return {
      id: hit.asset.id,
      organization_id: hit.link.organization_id,
      project_id: projectId,
      doc_category:
        documentCategoryDbToProjectDocCategory(hit.asset.category) ?? hit.asset.category,
      stage_at_upload: "survey",
      storage_path: hit.asset.storage_path,
      filename: hit.asset.filename,
      mime_type: hit.asset.mime_type,
      size_bytes: hit.asset.size_bytes,
      uploaded_by_id: hit.asset.uploaded_by_id,
      notes: hit.asset.notes,
      linked_entity_type: null,
      linked_entity_id: null,
      archived_at: new Date().toISOString(),
      created_at: hit.asset.created_at,
    };
  }

  return null;
}
