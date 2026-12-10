import type { ProjectDocument, ProjectListItem } from "@/lib/project-api-client";

const HANDOVER_CATEGORIES = new Set(["layout", "sld", "commissioning", "handover", "warranty"]);
const MAX_BYTES = 60 * 1024 * 1024;

export function handoverDocuments(projectId: string, documents: ProjectDocument[]) {
  return documents.filter(doc => doc.project_id === projectId && doc.owner === "project"
    && doc.source === "project_assets" && doc.verified_at && !doc.archived_at
    && HANDOVER_CATEGORIES.has(doc.doc_category));
}

export async function downloadProjectHandover(project: ProjectListItem, documents: ProjectDocument[]) {
  const files = handoverDocuments(project.id, documents);
  if (!files.length) throw new Error("Verify the project handover files before downloading.");
  if (files.reduce((bytes, file) => bytes + file.size_bytes, 0) > MAX_BYTES) {
    throw new Error("The pack exceeds 60 MB. Download its files individually.");
  }
  const { strToU8, zipSync } = await import("fflate");
  const entries: Record<string, Uint8Array> = {};
  let total = 0;
  const inventory: string[] = [];
  for (const [index, file] of files.entries()) {
    if (!file.download_url) throw new Error("Could not open " + file.filename + ". Refresh the documents and retry.");
    const response = await fetch(file.download_url, { credentials: "omit", cache: "no-store" });
    if (!response.ok) throw new Error("Could not download " + file.filename + ". Refresh the documents and retry.");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Could not read " + file.filename);
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      total += value.length;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new Error("The pack exceeds 60 MB. Download its files individually.");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const name = (index + 1) + "-" + file.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-150);
    entries["Documents/" + name] = bytes;
    inventory.push(file.doc_category + " — " + name);
  }
  entries["Handover.txt"] = strToU8([
    "Solar project handover",
    "Customer — " + (project.lead_name ?? project.official_name ?? ""),
    "Site — " + (project.accepted_order?.site ?? project.site_address ?? ""),
    "Capacity — " + (project.accepted_order?.capacity ?? project.capacity_kw ?? ""),
    "Commissioned — " + (project.actual_completion ?? ""),
    "Modules — " + (project.panel_brand ?? ""),
    "Inverter — " + (project.inverter_brand ?? ""),
    "", "Verified documents in this pack", ...inventory,
  ].join("\n"));
  const zip = Uint8Array.from(zipSync(entries, { level: 0 }));
  const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "solar-handover-" + (project.project_code || project.id).replace(/[^a-zA-Z0-9_-]/g, "-") + ".zip";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
