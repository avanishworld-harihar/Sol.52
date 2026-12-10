/**
 * Customer Documents Hub — read-only unified index (v2 asset tables only).
 */

import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { createProposalAssetSignedUrl } from "@/lib/proposal-asset-upload";
import { createProjectDocumentSignedUrl } from "@/lib/project-document-upload";
import { listProposalAssetsByCustomer } from "@/lib/proposal-asset-store";
import { getLabelForCategoryDb, type DocumentCategoryDb } from "@/lib/document-category-registry";
import { resolveDefaultOrgId } from "@/lib/project-store";
import type {
  UnifiedDocumentRow,
  UnifiedDocumentsQuery,
  UnifiedDocumentsResult,
  UnifiedProjectDocumentsQuery,
  UnifiedProjectDocumentsSummary,
} from "@/lib/unified-documents-types";

import { PROJECT_DOCUMENT_CATEGORIES, unifiedRowHubCategory, countByHubCategoryFromUnifiedRows } from "@/lib/documents-hub-ui-categories";

type StoredDocument = UnifiedDocumentRow & { resolveUrl: () => Promise<string | null> };

async function loadDocumentLinks(rows: StoredDocument[], withUrls = true): Promise<UnifiedDocumentRow[]> {
  const result: UnifiedDocumentRow[] = [];
  for (let start = 0; start < rows.length; start += 12) {
    const batch = rows.slice(start, start + 12);
    result.push(...await Promise.all(batch.map(async ({ resolveUrl, ...row }) => ({
      ...row, download_url: withUrls ? await resolveUrl() : null,
    }))));
  }
  return result;
}

function db() {
  return createSupabaseAdmin();
}

function encodeCursor(uploadedAt: string, id: string, rank: number): string {
  return Buffer.from(`${uploadedAt}|${id}|${rank}`, "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { uploadedAt: string; id: string; rank: number } | null {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8");
    const [uploadedAt, id, rank] = raw.split("|");
    if (!uploadedAt || !id) return null;
    return { uploadedAt, id, rank: Number(rank ?? 0) };
  } catch {
    return null;
  }
}

function matchesFilters(
  row: UnifiedDocumentRow,
  q: UnifiedDocumentsQuery
): boolean {
  if (q.owner && row.owner !== q.owner) return false;
  if (q.types?.length && !q.types.includes(row.category)) return false;
  if (q.projectId === "none" && row.project_id != null) return false;
  if (q.projectId && q.projectId !== "none" && row.project_id !== q.projectId) return false;
  if (q.from) {
    const t = new Date(row.uploaded_at).getTime();
    if (t < new Date(q.from).getTime()) return false;
  }
  if (q.to) {
    const t = new Date(row.uploaded_at).getTime();
    if (t > new Date(q.to).getTime()) return false;
  }
  if (q.q?.trim()) {
    const needle = q.q.trim().toLowerCase();
    if (!row.filename.toLowerCase().includes(needle)) return false;
  }
  return true;
}

async function signedProjectPath(path: string): Promise<string | null> {
  const r = await createProjectDocumentSignedUrl(path);
  return r.ok ? r.url : null;
}

async function loadProjectLabels(
  customerId: string,
  orgId: string | null
): Promise<Map<string, string>> {
  const client = db();
  const map = new Map<string, string>();
  if (!client) return map;
  let query = client
    .from("projects")
    .select("id, official_name, customer_name, design_workspace_name, lead_id")
    .or("lead_id.eq." + JSON.stringify(customerId) + ",design_customer_id.eq." + JSON.stringify(customerId))
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(50);
  if (orgId) query = query.eq("organization_id", orgId);
  const { data, error } = await query;
  if (error) throw new Error("Could not load linked projects.");
  for (const p of data ?? []) {
    const id = String(p.id);
    const label =
      String(p.design_workspace_name ?? "").trim() ||
      String(p.official_name ?? "").trim() ||
      String(p.customer_name ?? "").trim() ||
      "Project";
    map.set(id, label);
  }
  return map;
}

async function fetchNewCustomerAssets(
  customerId: string,
  orgId: string | null
): Promise<StoredDocument[]> {
  const client = db();
  if (!client) return [];
  let query = client
    .from("customer_assets")
    .select("*")
    .eq("customer_id", customerId)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(500);
  if (orgId) query = query.eq("organization_id", orgId);

  const { data, error } = await query;
  if (error) {
    if (error.code === "42P01" || /does not exist/i.test(error.message)) return [];
    throw new Error("Could not load document records.");
  }

  const rows: StoredDocument[] = [];
  for (const r of data ?? []) {
    const category = String(r.category) as DocumentCategoryDb;
    const path = String(r.storage_path ?? "");
    const resolveUrl = async () => {
      if (!path || path.startsWith("http")) return path || null;
      const { data: signed } = await client.storage.from(String(r.storage_bucket ?? "customer-files")).createSignedUrl(path, 3600);
      return signed?.signedUrl ?? null;
    };
    rows.push({
      id: String(r.id),
      owner: "customer",
      category,
      category_label: getLabelForCategoryDb(category),
      filename: String(r.filename),
      mime_type: r.mime_type != null ? String(r.mime_type) : null,
      size_bytes: Number(r.size_bytes) || 0,
      customer_id: customerId,
      project_id: null,
      project_label: null,
      proposal_id: null,
      proposal_revision: null,
      uploaded_at: String(r.created_at),
      download_url: null,
      resolveUrl,
      link_role: null,
      source: "customer_assets",
      notes: r.notes != null ? String(r.notes) : null,
    });
  }
  return rows;
}

async function fetchProposalAssets(
  customerId: string,
  orgId: string | null
): Promise<StoredDocument[]> {
  const assets = await listProposalAssetsByCustomer(customerId, orgId);
  const rows: StoredDocument[] = [];

  for (const r of assets) {
    const category = String(r.category) as DocumentCategoryDb;
    const path = String(r.storage_path ?? "");
    const resolveUrl = async () => {
      if (!path) return null;
      const signed = await createProposalAssetSignedUrl(path);
      return signed.ok ? signed.url : null;
    };
    rows.push({
      id: String(r.id),
      owner: "proposal",
      category,
      category_label: getLabelForCategoryDb(category),
      filename: String(r.filename),
      mime_type: r.mime_type != null ? String(r.mime_type) : null,
      size_bytes: Number(r.size_bytes) || 0,
      customer_id: customerId,
      project_id: null,
      project_label: null,
      proposal_id: String(r.proposal_id),
      proposal_revision: Number(r.revision_number) || null,
      uploaded_at: String(r.created_at),
      download_url: null,
      resolveUrl,
      link_role: null,
      source: "proposal_assets",
    });
  }
  return rows;
}

async function fetchNewProjectAssets(
  customerId: string,
  orgId: string | null,
  projectLabels: Map<string, string>,
  onlyProjectId?: string
): Promise<StoredDocument[]> {
  const client = db();
  if (!client) return [];
  let query = client
    .from("project_assets")
    .select("*")
    .eq("customer_id", customerId)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(500);
  if (orgId) query = query.eq("organization_id", orgId);

  if (onlyProjectId) query = query.eq("project_id", onlyProjectId);
  const { data, error } = await query;
  if (error) {
    if (error.code === "42P01" || /does not exist/i.test(error.message)) return [];
    throw new Error("Could not load document records.");
  }

  const rows: StoredDocument[] = [];
  for (const r of data ?? []) {
    const category = String(r.category) as DocumentCategoryDb;
    const path = String(r.storage_path ?? "");
    const resolveUrl = async () => path ? signedProjectPath(path) : null;
    const projectId = String(r.project_id);
    rows.push({
      id: String(r.id),
      owner: "project",
      category,
      category_label: getLabelForCategoryDb(category),
      filename: String(r.filename),
      mime_type: r.mime_type != null ? String(r.mime_type) : null,
      size_bytes: Number(r.size_bytes) || 0,
      customer_id: customerId,
      project_id: projectId,
      project_label: projectLabels.get(projectId) ?? null,
      proposal_id: null,
      proposal_revision: null,
      uploaded_at: String(r.created_at),
      download_url: null,
      resolveUrl,
      link_role: null,
      source: "project_assets",
      notes: r.notes != null ? String(r.notes) : null,
      verified_at: r.verified_at ? String(r.verified_at) : null,
    });
  }
  return rows;
}

function dedupeRowsBySourceId(rows: StoredDocument[]): StoredDocument[] {
  const seen = new Set<string>();
  const out: StoredDocument[] = [];
  const sorted = [...rows].sort(
    (a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime()
  );
  for (const row of sorted) {
    const key = `${row.source}:${row.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

export async function listUnifiedCustomerDocuments(
  customerId: string,
  query: UnifiedDocumentsQuery = {},
  organizationId?: string | null
): Promise<UnifiedDocumentsResult> {
  const orgId = organizationId ?? await resolveDefaultOrgId();
  const projectLabels = await loadProjectLabels(customerId, orgId);

  const [a, b, pa] = await Promise.all([
    fetchNewCustomerAssets(customerId, orgId),
    fetchNewProjectAssets(customerId, orgId, projectLabels),
    fetchProposalAssets(customerId, orgId),
  ]);

  let merged = dedupeRowsBySourceId([...a, ...b, ...pa]);
  merged = merged.filter((row) => matchesFilters(row, query));
  const counts = countByHubCategoryFromUnifiedRows(merged);
  if (query.hubCategory) merged = merged.filter(row => unifiedRowHubCategory(row) === query.hubCategory);
  const rank = (row: UnifiedDocumentRow) => query.workflowOrder ? PROJECT_DOCUMENT_CATEGORIES.indexOf(unifiedRowHubCategory(row)) : 0;
  merged.sort(
    (x, y) => rank(x) - rank(y) || new Date(y.uploaded_at).getTime() - new Date(x.uploaded_at).getTime() || y.id.localeCompare(x.id)
  );

  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  if (cursor) {
    const ct = new Date(cursor.uploadedAt).getTime();
    merged = merged.filter((row) => {
      const t = new Date(row.uploaded_at).getTime();
      const categoryRank = rank(row);
      if (categoryRank !== cursor.rank) return categoryRank > cursor.rank;
      return t < ct || (t === ct && row.id < cursor.id);
    });
  }

  const limit = Math.min(100, Math.max(1, query.limit ?? 40));
  const page = merged.slice(0, limit);
  const next =
    merged.length > limit && page.length > 0
      ? encodeCursor(page[page.length - 1]!.uploaded_at, page[page.length - 1]!.id, rank(page[page.length - 1]!))
      : null;

  const facets = {
    projects: [...projectLabels.entries()].map(([id, label]) => ({ id, label })),
  };

  return {
    items: await loadDocumentLinks(page),
    next_cursor: next,
    counts,
    total_in_page: page.length,
    facets,
  };
}

function matchesProjectQuery(
  row: UnifiedDocumentRow,
  q: UnifiedProjectDocumentsQuery,
  projectId: string
): boolean {
  if (q.owner && row.owner !== q.owner) return false;
  if (q.category && row.category !== q.category) return false;
  if (q.q?.trim()) {
    const needle = q.q.trim().toLowerCase();
    if (!row.filename.toLowerCase().includes(needle)) return false;
  }
  if (row.owner === "project" && row.project_id && row.project_id !== projectId) {
    return false;
  }
  return true;
}

function summarizeProjectDocuments(items: UnifiedDocumentRow[]): UnifiedProjectDocumentsSummary {
  const by_category: Record<string, number> = {};
  const by_owner: Record<string, number> = {};
  for (const row of items) {
    by_category[row.category] = (by_category[row.category] ?? 0) + 1;
    by_owner[row.owner] = (by_owner[row.owner] ?? 0) + 1;
  }
  return { total: items.length, by_category, by_owner };
}

/**
 * Unified project hub read: project_assets for this project + all customer_assets
 * for linked lead + proposal_assets for linked customer.
 */
export async function listUnifiedProjectDocuments(
  projectId: string,
  query: UnifiedProjectDocumentsQuery = {},
  withUrls = true
): Promise<{ items: UnifiedDocumentRow[]; summary: UnifiedProjectDocumentsSummary }> {
  const client = db();
  if (!client) {
    return { items: [], summary: { total: 0, by_category: {}, by_owner: {} } };
  }

  const { data: project } = await client
    .from("projects")
    .select("id, lead_id, design_customer_id, organization_id, official_name, customer_name, accepted_order")
    .eq("id", projectId)
    .maybeSingle();

  if (!project) {
    return { items: [], summary: { total: 0, by_category: {}, by_owner: {} } };
  }

  const leadId = project.lead_id ?? project.design_customer_id ?? null;
  const orgId = project.organization_id ?? await resolveDefaultOrgId();
  const projectLabel =
    String(project.official_name ?? "").trim() ||
    String(project.customer_name ?? "").trim() ||
    "Project";

  const rows: StoredDocument[] = [];

  if (leadId) {
    const projectLabels = new Map([[projectId, projectLabel]]);
    const [customerRows, projectRows, proposalRows] = await Promise.all([
      fetchNewCustomerAssets(leadId, orgId),
      fetchNewProjectAssets(leadId, orgId, projectLabels, projectId),
      fetchProposalAssets(leadId, orgId),
    ]);

    const acceptedProposalId = project.accepted_order?.proposal_id;
    rows.push(...customerRows, ...proposalRows.filter(row => !acceptedProposalId || row.proposal_id === acceptedProposalId));
    rows.push(...projectRows.filter((r) => r.project_id === projectId));
  } else {
    const orgIdOnly = orgId;
    let queryPa = client
      .from("project_assets")
      .select("*")
      .eq("project_id", projectId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(500);
    if (orgIdOnly) queryPa = queryPa.eq("organization_id", orgIdOnly);
    const { data: pas, error } = await queryPa;
    if (error) throw new Error("Could not load project files.");
    for (const r of pas ?? []) {
      const category = String(r.category) as DocumentCategoryDb;
      const path = String(r.storage_path ?? "");
      const resolveUrl = async () => path ? signedProjectPath(path) : null;
      rows.push({
        id: String(r.id),
        owner: "project",
        category,
        category_label: getLabelForCategoryDb(category),
        filename: String(r.filename),
        mime_type: r.mime_type != null ? String(r.mime_type) : null,
        size_bytes: Number(r.size_bytes) || 0,
        customer_id: String(r.customer_id ?? ""),
        project_id: projectId,
        project_label: projectLabel,
        proposal_id: null,
        proposal_revision: null,
        uploaded_at: String(r.created_at),
        download_url: null,
        resolveUrl,
        link_role: null,
        source: "project_assets",
        notes: r.notes != null ? String(r.notes) : null,
        verified_at: r.verified_at ? String(r.verified_at) : null,
      });
    }
  }

  const deduped = dedupeRowsBySourceId(rows);
  const filtered = deduped
    .filter((row) => matchesProjectQuery(row, query, projectId))
    .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime());

  return { items: await loadDocumentLinks(filtered, withUrls), summary: summarizeProjectDocuments(filtered) };
}

export async function getUnifiedProjectDocumentsSummary(
  projectId: string
): Promise<UnifiedProjectDocumentsSummary> {
  const { summary } = await listUnifiedProjectDocuments(projectId, {}, false);
  return summary;
}
