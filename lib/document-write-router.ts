/**
 * Document upload router — v2 asset tables only (customer_assets, project_assets, asset_links).
 * Legacy tables customer_files / project_documents are not read or written at runtime.
 */

import { PRIVATE_CUSTOMER_FILES_BUCKET, uploadCustomerFile, type CustomerFileType } from "@/lib/customer-file-upload";
import {
  buildProjectDocumentStoragePath,
  uploadProjectDocumentFile,
} from "@/lib/project-document-upload";
import {
  customerFileTypeToAssetCategory,
  customerAssetToLegacyFileRow,
  insertCustomerAsset,
} from "@/lib/customer-asset-store";
import {
  insertProjectAsset,
  projectAssetToLegacyDocumentRow,
} from "@/lib/project-asset-store";
import { upsertAssetLink, linkCustomerAssetToActiveProjects } from "@/lib/asset-link-store";
import {
  isCustomerOwnedProjectDocCategory,
  projectDocCategoryToCustomerAssetCategory,
  projectDocCategoryToProjectAssetCategory,
} from "@/lib/document-category-registry";
import type { ProjectDocumentCategory } from "@/lib/project-document-types";
import { formatHubCategoryNotes } from "@/lib/documents-hub-ui-categories";
import { resolveDefaultOrgId } from "@/lib/project-store";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { supabase } from "@/lib/supabase";

function db() {
  return createSupabaseAdmin() ?? supabase;
}

export type CustomerUploadResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string };

export async function writeCustomerFileUpload(input: {
  organizationId?: string | null;
  leadId: string;
  fileBuffer: Buffer;
  mimeType: string;
  fileType: CustomerFileType;
  notes?: string;
  fileName: string;
}): Promise<CustomerUploadResult> {
  const orgId = input.organizationId ?? await resolveDefaultOrgId();
  if (!orgId) return { ok: false, error: "organization_not_configured" };

  const uploaded = await uploadCustomerFile(
    input.leadId,
    input.fileBuffer,
    input.mimeType,
    input.fileType,
    input.fileName
  );
  if (!uploaded.ok || !uploaded.path) {
    return { ok: false, error: uploaded.error ?? "upload_failed" };
  }

  const category = customerFileTypeToAssetCategory(input.fileType);
  const asset = await insertCustomerAsset({
    organizationId: orgId,
    customerId: input.leadId,
    category,
    notes: input.notes,
    storagePath: uploaded.path,
    storageBucket: PRIVATE_CUSTOMER_FILES_BUCKET,
    filename: input.fileName.slice(0, 255) || "upload",
    mimeType: input.mimeType,
    sizeBytes: input.fileBuffer.length,
  });

  if (!asset) return { ok: false, error: "customer_asset_insert_failed" };

  await linkCustomerAssetToActiveProjects({
    organizationId: orgId,
    customerId: input.leadId,
    assetId: asset.id,
    category,
  });

  return {
    ok: true,
    data: customerAssetToLegacyFileRow(asset, input.fileType),
  };
}

/**
 * Customer Documents Hub — upload by project doc_category (same registry as Project Hub).
 */
export async function writeCustomerHubCategoryUpload(input: {
  organizationId?: string | null;
  leadId: string;
  docCategory: ProjectDocumentCategory;
  fileBuffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<CustomerUploadResult | ProjectUploadResult> {
  const orgId = input.organizationId ?? await resolveDefaultOrgId();
  if (!orgId) return { ok: false, error: "organization_not_configured" };

  if (isCustomerOwnedProjectDocCategory(input.docCategory)) {
    return writeCustomerOwnedHubCategoryUpload({ ...input, organizationId: orgId });
  }

  const client = db();
  if (!client) return { ok: false, error: "database_unavailable" };
  const { data: projects, error } = await client.from("projects")
    .select("id, current_stage").eq("lead_id", input.leadId)
    .eq("organization_id", orgId).is("archived_at", null).limit(2);
  if (error) return { ok: false, error: "Could not verify the project for this file." };
  if (projects.length > 1) return { ok: false, error: "Choose the project for this document." };
  if (projects.length === 1) {
    return writeProjectDocumentUpload({
      ...input, organizationId: orgId, projectId: String(projects[0].id),
      customerId: input.leadId, stageAtUpload: String(projects[0].current_stage ?? "survey"),
    });
  }

  return writeCustomerFileUpload({
    notes: formatHubCategoryNotes(input.docCategory),
    organizationId: orgId,
    leadId: input.leadId,
    fileBuffer: input.fileBuffer,
    mimeType: input.mimeType,
    fileType: "document",
    fileName: input.fileName,
  });
}

async function writeCustomerOwnedHubCategoryUpload(input: {
  organizationId: string;
  leadId: string;
  docCategory: ProjectDocumentCategory;
  fileBuffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<CustomerUploadResult> {
  const cat = projectDocCategoryToCustomerAssetCategory(input.docCategory);
  if (!cat) return { ok: false, error: "invalid_customer_doc_category" };

  const fileType: CustomerFileType =
    cat === "bill" ? "bill" : cat === "survey_media" ? "document" : "site_image";

  const orgId = input.organizationId;

  const uploaded = await uploadCustomerFile(
    input.leadId,
    input.fileBuffer,
    input.mimeType,
    fileType,
    input.fileName
  );
  if (!uploaded.ok || !uploaded.path) {
    return { ok: false, error: uploaded.error ?? "upload_failed" };
  }

  const asset = await insertCustomerAsset({
    organizationId: orgId,
    customerId: input.leadId,
    category: cat,
    storagePath: uploaded.path,
    storageBucket: PRIVATE_CUSTOMER_FILES_BUCKET,
    filename: input.fileName.slice(0, 255) || "upload",
    mimeType: input.mimeType,
    sizeBytes: input.fileBuffer.length,
  });
  if (!asset) return { ok: false, error: "customer_asset_insert_failed" };

  await linkCustomerAssetToActiveProjects({
    organizationId: orgId,
    customerId: input.leadId,
    assetId: asset.id,
    category: cat,
  });

  return {
    ok: true,
    data: customerAssetToLegacyFileRow(asset, fileType),
  };
}

export type ProjectUploadResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; error: string };

export async function writeProjectDocumentUpload(input: {
  organizationId: string;
  projectId: string;
  customerId: string | null;
  docCategory: ProjectDocumentCategory;
  stageAtUpload: string;
  fileBuffer: Buffer;
  mimeType: string;
  fileName: string;
  uploadedById?: string | null;
  notes?: string | null;
  linkedEntityType?: string | null;
  linkedEntityId?: string | null;
}): Promise<ProjectUploadResult> {
  const customerId = input.customerId?.trim();
  if (!customerId) {
    return { ok: false, error: "project_missing_lead_id" };
  }

  if (isCustomerOwnedProjectDocCategory(input.docCategory)) {
    const cat = projectDocCategoryToCustomerAssetCategory(input.docCategory);
    if (!cat) return { ok: false, error: "invalid_customer_doc_category" };

    const uploaded = await uploadCustomerFile(
      customerId,
      input.fileBuffer,
      input.mimeType,
      cat === "bill" ? "bill" : "site_image",
      input.fileName
    );
    if (!uploaded.ok || !uploaded.path) {
      return { ok: false, error: uploaded.error ?? "upload_failed" };
    }

    const asset = await insertCustomerAsset({
      organizationId: input.organizationId,
      customerId,
      category: cat,
      storagePath: uploaded.path,
      storageBucket: PRIVATE_CUSTOMER_FILES_BUCKET,
      filename: input.fileName || "upload",
      mimeType: input.mimeType,
      sizeBytes: input.fileBuffer.length,
      uploadedById: input.uploadedById ?? null,
      notes: input.notes,
    });
    if (!asset) return { ok: false, error: "customer_asset_insert_failed" };

    await upsertAssetLink({
      organizationId: input.organizationId,
      assetId: asset.id,
      customerId,
      projectId: input.projectId,
      linkRole: cat,
    });

    return {
      ok: true,
      data: {
        id: asset.id,
        organization_id: input.organizationId,
        project_id: input.projectId,
        doc_category: input.docCategory,
        stage_at_upload: input.stageAtUpload,
        storage_path: asset.storage_path,
        filename: asset.filename,
        mime_type: asset.mime_type,
        size_bytes: asset.size_bytes,
        uploaded_by_id: asset.uploaded_by_id,
        notes: asset.notes,
        linked_entity_type: input.linkedEntityType,
        linked_entity_id: input.linkedEntityId,
        archived_at: null,
        created_at: asset.created_at,
        _source: "customer_assets",
      },
    };
  }

  const projCat = projectDocCategoryToProjectAssetCategory(input.docCategory);
  if (!projCat) return { ok: false, error: "invalid_project_doc_category" };

  const documentId = crypto.randomUUID();
  const storagePath = buildProjectDocumentStoragePath({
    organizationId: input.organizationId,
    projectId: input.projectId,
    documentId,
    mimeType: input.mimeType,
    fileName: input.fileName,
  });

  const uploaded = await uploadProjectDocumentFile({
    storagePath,
    fileBuffer: input.fileBuffer,
    mimeType: input.mimeType,
  });
  if (!uploaded.ok) return { ok: false, error: uploaded.error ?? "upload_failed" };

  const asset = await insertProjectAsset({
    organizationId: input.organizationId,
    customerId,
    projectId: input.projectId,
    category: projCat,
    storagePath,
    filename: input.fileName || "upload",
    mimeType: input.mimeType,
    sizeBytes: input.fileBuffer.length,
    uploadedById: input.uploadedById,
    notes: [formatHubCategoryNotes(input.docCategory), input.notes].filter(Boolean).join(" "),
  });
  if (!asset) return { ok: false, error: "project_asset_insert_failed" };

  return {
    ok: true,
    data: projectAssetToLegacyDocumentRow(asset, input.stageAtUpload),
  };
}

/** GET /files — customer_assets shaped like legacy customer_files for CRM compat. */
export async function listCustomerFilesForApi(leadId: string, organizationId?: string | null): Promise<Record<string, unknown>[]> {
  const orgId = organizationId ?? await resolveDefaultOrgId();
  const { listCustomerAssets } = await import("@/lib/customer-asset-store");
  const assets = await listCustomerAssets(leadId, orgId);
  const client = db();
  const assetRows = await Promise.all(assets.map(async a => {
    const row = customerAssetToLegacyFileRow(
      a, a.category === "bill" ? "bill" : a.category === "survey_media" ? "document" : "site_image"
    );
    if (!client || a.storage_path.startsWith("http")) return row;
    const { data } = await client.storage.from(a.storage_bucket).createSignedUrl(a.storage_path, 900);
    return { ...row, file_url: data?.signedUrl ?? null };
  }));

  return assetRows.sort(
    (a, b) =>
      new Date(String(b.created_at)).getTime() - new Date(String(a.created_at)).getTime()
  );
}
