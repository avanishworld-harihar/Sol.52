"use client";

import { downloadProjectHandover, handoverDocuments } from "@/lib/project-handover";

import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";
import { FolderOpen, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { HubCategoryChips } from "@/components/documents/hub-category-chips";
import { HubCategoryUpload } from "@/components/documents/hub-category-upload";
import { HubDocumentCard } from "@/components/documents/hub-document-card";
import { projectDocCategoryToProjectAssetCategory } from "@/lib/document-category-registry";
import { useAppSession } from "@/hooks/use-app-session";
import { useToast } from "@/components/ui/toast-center";
import { useDocumentSync } from "@/hooks/use-document-sync";
import type { ProjectDocumentCategory } from "@/lib/project-document-types";
import {
  HUB_DOCUMENT_CATEGORY_CHIPS,
  countByHubCategoryFromProjectDocs,
  hubUploadAccept,
  projectDocHubCategory,
  PROJECT_DOCUMENT_CATEGORY_LABELS,
  PROJECT_DOCUMENT_CATEGORIES,
} from "@/lib/documents-hub-ui-categories";
import {
  archiveProjectDocument,
  fetchProjectDocuments,
  projectDocumentsKey,
  uploadProjectDocument,
  type ProjectDocument,
  type ProjectListItem,
} from "@/lib/project-api-client";
import { cn } from "@/lib/utils";
import type { DocumentOwner } from "@/lib/document-category-registry";

const STAGE_FILES: Record<string, ProjectDocumentCategory[]> = {
  survey: ["electricity_bill", "roof_photo", "meter_photo"],
  design: ["layout", "sld"],
  approval: ["agreement"],
  installation: ["installation_photo"],
  net_metering: ["commissioning", "handover"],
  completed: ["commissioning", "handover", "warranty"],
};

function inferOwner(doc: ProjectDocument): DocumentOwner {
  if (doc.owner === "customer" || doc.owner === "project" || doc.owner === "proposal") {
    return doc.owner;
  }
  if (doc.source === "customer_assets") return "customer";
  if (doc.source === "proposal_assets") return "proposal";
  return "project";
}

export function ProjectHubDocumentsTab({
  project,
  enabled,
}: {
  project: ProjectListItem;
  enabled: boolean;
}) {
  const toast = useToast();
  const { session } = useAppSession();
  const [packing, setPacking] = useState(false);
  const [movingDocument, setMovingDocument] = useState<string | null>(null);
  const docsKey = enabled ? projectDocumentsKey(project.id) : null;
  const [categoryFilter, setCategoryFilter] = useState<ProjectDocumentCategory | "all">("all");

  const {
    data: documents,
    error,
    isLoading,
    isValidating,
    mutate,
  } = useSWR(docsKey, fetchProjectDocuments, {
    revalidateOnFocus: true,
    dedupingInterval: 3_000,
  });

  const refresh = useCallback(() => mutate(), [mutate]);
  const notify = useDocumentSync(enabled ? (project.lead_id ?? project.design_customer_id ?? null) : null, refresh);

  const counts = useMemo(
    () => countByHubCategoryFromProjectDocs(documents ?? []),
    [documents]
  );

  const chips = useMemo(
    () =>
      HUB_DOCUMENT_CATEGORY_CHIPS.map((c) => ({
        id: c.id,
        label: c.label,
        count: counts[c.id] ?? 0,
      })),
    [counts]
  );

  const filtered = useMemo(() => {
    const list = documents ?? [];
    if (categoryFilter === "all") return [...list].sort((a, b) =>
      PROJECT_DOCUMENT_CATEGORIES.indexOf(projectDocHubCategory(a)) - PROJECT_DOCUMENT_CATEGORIES.indexOf(projectDocHubCategory(b))
    );
    return list.filter((d) => d.doc_category === categoryFilter);
  }, [documents, categoryFilter]);

  const activeChip = HUB_DOCUMENT_CATEGORY_CHIPS.find((c) => c.id === categoryFilter);
  const canUpload = categoryFilter !== "all" && activeChip?.uploadable;
  const categoryLabel = activeChip?.label ?? "";

  async function handleUpload(file: File) {
    if (categoryFilter === "all") return;
    const res = await uploadProjectDocument(project.id, file, { docCategory: categoryFilter });
    if (!res.ok) throw new Error(res.error ?? "Upload failed");
  }

  async function updateDocument(id: string, patch: { doc_category: string } | { verified: boolean }) {
    setMovingDocument(id);
    try {
      const response = await fetch(projectDocumentsKey(project.id) + "/" + encodeURIComponent(id), {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Could not save document details.");
      notify();
      await refresh();
    } catch (error) {
      toast.error("Could not update file", error instanceof Error ? error.message : "Try again.");
    } finally {
      setMovingDocument(null);
    }
  }

  if (!enabled) return null;

  if (isLoading && documents === undefined) {
    return (
      <div id="project-hub-panel-documents" role="tabpanel" className="space-y-4">
        <Skeleton className="h-10 rounded-xl" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-48 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Card
        id="project-hub-panel-documents"
        role="tabpanel"
        className="border-red-200/90 bg-red-50/90 dark:border-red-900/50 dark:bg-red-950/30"
      >
        <CardContent className="space-y-3 p-5">
          <p className="text-sm font-extrabold text-red-800 dark:text-red-200">
            Could not load documents
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div
      id="project-hub-panel-documents"
      role="tabpanel"
      aria-labelledby="project-hub-tab-documents"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {counts.all ?? 0} file{(counts.all ?? 0) === 1 ? "" : "s"} linked to this project
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={isValidating}
          onClick={() => void refresh()}
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", isValidating && "animate-spin")}
            aria-hidden
          />
          Refresh
        </Button>
      </div>

      {project.current_stage === "completed" && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={packing || !handoverDocuments(project.id, documents ?? []).length}
            onClick={async () => {
              setPacking(true);
              try { await downloadProjectHandover(project, await refresh() ?? []); }
              catch (error) { toast.error(error instanceof Error ? error.message : "Could not download handover pack."); }
              finally { setPacking(false); }
            }}>{packing ? "Preparing ZIP…" : "Download handover ZIP"}</Button>
          <p className="text-sm text-muted-foreground">Includes verified project drawings, commissioning, handover and warranty files.</p>
        </div>
      )}
      {STAGE_FILES[project.current_stage]?.length > 0 && <section aria-label="Documents for this stage" className="rounded-xl border bg-background p-3">
        <h2 className="text-sm font-semibold">{project.current_stage === "completed" ? "Handover documents" : "Documents for this stage"}</h2>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {(STAGE_FILES[project.current_stage] ?? []).map(category => (
            <li key={category}>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm" aria-pressed={categoryFilter === category} onClick={() => setCategoryFilter(category)}>
                <span>{PROJECT_DOCUMENT_CATEGORY_LABELS[category]}</span>
                <span className="text-xs text-muted-foreground">{documents?.some(doc => projectDocHubCategory(doc) === category && doc.verified_at) ? "Verified" : counts[category] ? "Uploaded" : !documents ? "Checking…" : "Pending"}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>}
      <HubCategoryChips
        chips={chips}
        activeId={categoryFilter}
        onSelect={(id) => setCategoryFilter(id as ProjectDocumentCategory | "all")}
      />

      {canUpload && activeChip ? (
        <HubCategoryUpload
          categoryLabel={categoryLabel}
          accept={hubUploadAccept(categoryFilter as ProjectDocumentCategory)}
          onUploaded={async () => { notify(); await refresh(); }}
          onFile={handleUpload}
        />
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Select a category above to upload. Files are stored under that category automatically.
        </p>
      )}

      {filtered.length === 0 ? (
        <Card className="page-lite-item border-dashed border-slate-200 dark:border-white/10">
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <FolderOpen className="h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">No documents yet</p>
            {canUpload ? (
              <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Upload {categoryLabel.toLowerCase()} files using the area above.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((doc) => {
            const owner = inferOwner(doc);
            return (
              <HubDocumentCard
                key={doc.id}
                id={doc.id}
                filename={doc.filename}
                mimeType={doc.mime_type}
                downloadUrl={doc.download_url ?? null}
                uploadedAt={doc.created_at}
                sizeBytes={doc.size_bytes}
                owner={owner}
                footer={owner === "project" ? (
                  <div className="space-y-2"><label className="block text-xs text-slate-500">
                    <span>Move to category</span>
                    <select aria-label={"Move " + doc.filename + " to category"} className="ss-select min-h-11 w-full" value={projectDocHubCategory(doc)} disabled={movingDocument !== null}
                      onChange={event => void updateDocument(doc.id, { doc_category: event.target.value })}>
                      {PROJECT_DOCUMENT_CATEGORIES.filter(category => projectDocCategoryToProjectAssetCategory(category)).map(category =>
                        <option key={category} value={category}>{PROJECT_DOCUMENT_CATEGORY_LABELS[category]}</option>
                      )}
                    </select>
                  </label>
                  {doc.verified_at && <p className="text-xs text-teal-700 dark:text-teal-300">Verified · {new Date(doc.verified_at).toLocaleDateString("en-IN")}</p>}
                  {session?.signedIn && <Button variant="outline" size="sm" className="w-full" disabled={movingDocument !== null}
                    onClick={() => void updateDocument(doc.id, { verified: !doc.verified_at })}>
                    {doc.verified_at ? "Clear verification" : "Mark verified"}
                  </Button>}</div>
                ) : <span className="text-xs text-slate-500">{PROJECT_DOCUMENT_CATEGORY_LABELS[projectDocHubCategory(doc)]}</span>}
                onDelete={
                  owner !== "proposal"
                    ? async () => {
                        const res = await archiveProjectDocument(project.id, doc.id);
                        if (!res.ok) throw new Error(res.error ?? "delete_failed");
                        notify();
                        await refresh();
                      }
                    : undefined
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
