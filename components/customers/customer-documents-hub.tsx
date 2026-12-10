"use client";

import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";
import { FolderOpen, Loader2, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HubCategoryChips } from "@/components/documents/hub-category-chips";
import { HubCategoryUpload } from "@/components/documents/hub-category-upload";
import { HubDocumentCard } from "@/components/documents/hub-document-card";
import {
  fetchCustomerDocuments,
  uploadCustomerHubDocument,
} from "@/lib/customer-documents-client";
import {
  HUB_DOCUMENT_CATEGORY_CHIPS,
  PROJECT_DOCUMENT_CATEGORY_LABELS,
  hubUploadAccept,
  unifiedRowHubCategory,
  type HubDocumentCategoryFilter,
} from "@/lib/documents-hub-ui-categories";
import { uploadProjectDocument } from "@/lib/project-api-client";
import { isCustomerOwnedProjectDocCategory } from "@/lib/document-category-registry";
import { useDocumentSync } from "@/hooks/use-document-sync";
import type { ProjectDocumentCategory } from "@/lib/project-document-types";

export function CustomerDocumentsHub({ customerId }: { customerId: string }) {
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<HubDocumentCategoryFilter>("all");
  const [cursors, setCursors] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const cursor = cursors[cursors.length - 1];
  const { data, error, isLoading, isValidating, mutate } = useSWR(
    ["customer-documents", customerId, searchDebounced, categoryFilter, cursor ?? ""],
    () => fetchCustomerDocuments(customerId, {
      q: searchDebounced, hubCategory: categoryFilter, cursor,
    })
  );
  const filtered = data?.items ?? [];
  const counts = data?.counts;
  const projects = data?.facets.projects ?? [];
  const needsProject = categoryFilter !== "all" && !isCustomerOwnedProjectDocCategory(categoryFilter) && projects.length > 0;
  const selectedProject = projects.length === 1 ? projects[0].id : projects.find(project => project.id === target)?.id;
  const notify = useDocumentSync(customerId, mutate);

  const chips = useMemo(
    () =>
      HUB_DOCUMENT_CATEGORY_CHIPS.map((c) => ({
        id: c.id,
        label: c.label,
        count: counts?.[c.id] ?? 0,
      })),
    [counts]
  );

  const activeCategory = HUB_DOCUMENT_CATEGORY_CHIPS.find((c) => c.id === categoryFilter);
  const canUpload = categoryFilter !== "all" && activeCategory?.uploadable;

  const refreshAll = useCallback(async () => {
    await mutate();
  }, [mutate]);

  const handleSearchSubmit = useCallback(() => {
    setSearchDebounced(search.trim());
    setCursors([]);
  }, [search]);

  async function handleUpload(file: File) {
    if (categoryFilter === "all") return;
    if (needsProject && !selectedProject) throw new Error("Choose a project first.");
    const res = needsProject && selectedProject
      ? await uploadProjectDocument(selectedProject, file, { docCategory: categoryFilter })
      : await uploadCustomerHubDocument(customerId, file, categoryFilter);
    if (!res.ok) throw new Error(res.error ?? "Upload failed");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {counts ? counts.all + (counts.all === 1 ? " file" : " files") : "Documents"}{searchDebounced ? " matching your search" : " for this customer"}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={isValidating}
          onClick={() => void refreshAll()}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isValidating ? "animate-spin" : ""}`} aria-hidden />
          Refresh
        </Button>
      </div>

      <HubCategoryChips
        chips={chips}
        activeId={categoryFilter}
        onSelect={(id) => {
          setCategoryFilter(id as HubDocumentCategoryFilter);
          setCursors([]);
        }}
      />

      {needsProject && (
        <label className="block space-y-1 text-xs font-semibold">
          <span>Upload to project</span>
          <select className="ss-select w-full sm:max-w-md" value={selectedProject ?? ""} onChange={event => setTarget(event.target.value)}>
            <option value="" disabled>Choose a project</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.label}</option>)}
          </select>
        </label>
      )}

      {canUpload && activeCategory ? (
        <HubCategoryUpload
          categoryLabel={activeCategory.label}
          accept={hubUploadAccept(categoryFilter as ProjectDocumentCategory)}
          disabled={isLoading || !!error || (needsProject && !selectedProject)}
          onUploaded={async () => { notify(); await refreshAll(); }}
          onFile={handleUpload}
        />
      ) : categoryFilter === "all" ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Select a category above to upload. Project and proposal files appear under their categories automatically.
        </p>
      ) : null}

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearchSubmit()}
            placeholder="Search by filename…"
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-medium dark:border-white/10 dark:bg-white/5"
            aria-label="Search documents by filename"
          />
        </div>
        <Button type="button" size="sm" className="h-10 shrink-0" onClick={handleSearchSubmit}>
          Search
        </Button>
      </div>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
          {error instanceof Error ? error.message : "Could not load documents"}
        </p>
      ) : null}

      {isLoading && filtered.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm font-semibold text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          Loading documents…
        </div>
      ) : null}

      {!error && !isLoading && filtered.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-200 py-10 text-center dark:border-white/15">
          <FolderOpen className="h-10 w-10 text-slate-300" aria-hidden />
          <p className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200">{searchDebounced ? "No matching documents" : "No documents in this category"}</p>
          {canUpload ? (
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Use the upload area above to add a {activeCategory?.label.toLowerCase()}.
            </p>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((row) => (
            <HubDocumentCard
              key={`${row.source}-${row.id}`}
              id={row.id}
              filename={row.filename}
              mimeType={row.mime_type}
              downloadUrl={row.download_url}
              uploadedAt={row.uploaded_at}
              sizeBytes={row.size_bytes}
              owner={row.owner}
              footer={<span className="text-xs text-slate-500">{row.verified_at && "Verified · "}{PROJECT_DOCUMENT_CATEGORY_LABELS[unifiedRowHubCategory(row)]}{row.project_label && " · " + row.project_label}</span>}
            />
          ))}
        </div>
      )}

      {(cursors.length > 0 || data?.next_cursor) && (
        <nav aria-label="Document pages" className="flex items-center justify-between gap-2">
          <Button variant="outline" disabled={!cursors.length || isValidating} onClick={() => setCursors(stack => stack.slice(0, -1))}>Previous</Button>
          <span className="text-xs">Page {cursors.length + 1}</span>
          <Button variant="outline" disabled={!data?.next_cursor || isValidating} onClick={() => data?.next_cursor && setCursors(stack => [...stack, data.next_cursor!])}>Next</Button>
        </nav>
      )}
    </div>
  );
}
