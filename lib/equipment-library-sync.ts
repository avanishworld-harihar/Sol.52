import { createHash } from "crypto";
import {
  BUILT_IN_EQUIPMENT_LIBRARY,
  equipmentLibrarySchema,
  type EquipmentLibrary,
  type EquipmentSourceState,
} from "@/lib/equipment-library";
import {
  EQUIPMENT_DATASHEET_PARSER_VERSION,
  extractPdfText,
  parseInverterDatasheetText,
  parseModuleDatasheetText,
} from "@/lib/equipment-datasheet-parser";
import { inverterProfileSchema, pvModuleProfileSchema } from "@/lib/equipment-engineering";

type OfficialSource = {
  equipmentId: string;
  kind: "module" | "inverter";
  url: string;
  parser: "official_datasheet_extract" | "official_datasheet_watch" | "official_page_watch";
};

/** Curated manufacturer-owned sources only. Never accept arbitrary URLs here. */
export const OFFICIAL_EQUIPMENT_SOURCES: OfficialSource[] = [
  {
    equipmentId: "sungrow-mg5rl",
    kind: "inverter",
    url: "https://info-support.sungrowpower.com/datasheet-materials/de58dcf3-84b9-4f96-af76-f00a9df37dfa.pdf",
    parser: "official_datasheet_watch",
  },
  {
    equipmentId: "sungrow-sg110cx",
    kind: "inverter",
    url: "https://en.sungrowpower.com/upload/documentFile/DS_SG110CX%20Datasheet_V14_EN.pdf.pdf",
    parser: "official_datasheet_watch",
  },
];

function sourcesForLibrary(library: EquipmentLibrary): OfficialSource[] {
  const sources = new Map(
    OFFICIAL_EQUIPMENT_SOURCES.map((source) => [source.equipmentId, source])
  );
  library.modules.forEach((entry) => {
    if (!entry.source.url || sources.has(entry.id)) return;
    sources.set(entry.id, {
      equipmentId: entry.id,
      kind: "module",
      url: entry.source.url,
      parser: entry.source.kind === "manufacturer_page" ? "official_page_watch" : "official_datasheet_extract",
    });
  });
  library.inverters.forEach((entry) => {
    if (!entry.source.url || sources.has(entry.id)) return;
    sources.set(entry.id, {
      equipmentId: entry.id,
      kind: "inverter",
      url: entry.source.url,
      parser: entry.source.kind === "manufacturer_page" ? "official_page_watch" : "official_datasheet_extract",
    });
  });
  return [...sources.values()];
}

function different(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) > 0.001;
  return a !== b;
}

function hash(bytes: ArrayBuffer): string {
  return createHash("sha256").update(Buffer.from(bytes)).digest("hex");
}

/**
 * Refresh official sources. A changed datasheet is quarantined instead of
 * silently changing electrical limits; verified calculations keep using the
 * last approved revision until the new document is reviewed.
 */
export async function syncOfficialEquipmentLibrary(
  current: EquipmentLibrary = BUILT_IN_EQUIPMENT_LIBRARY
): Promise<EquipmentLibrary> {
  let library = equipmentLibrarySchema.parse(current);
  const checkedAt = new Date().toISOString();
  const states: EquipmentSourceState[] = [];
  const downloads = new Map<string, Promise<ArrayBuffer>>();
  const extractedText = new Map<string, Promise<string>>();

  function download(url: string): Promise<ArrayBuffer> {
    const existing = downloads.get(url);
    if (existing) return existing;
    const pending = (async () => {
      const response = await fetch(url, {
        cache: "no-store",
        redirect: "follow",
        signal: AbortSignal.timeout(25_000),
        headers: { "User-Agent": "Sol52-Equipment-Library/1.1" },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 100 || bytes.byteLength > 20_000_000) {
        throw new Error("Unexpected source size");
      }
      return bytes;
    })();
    downloads.set(url, pending);
    return pending;
  }

  function pdfText(url: string, bytes: ArrayBuffer): Promise<string> {
    const existing = extractedText.get(url);
    if (existing) return existing;
    const pending = extractPdfText(bytes.slice(0));
    extractedText.set(url, pending);
    return pending;
  }

  const officialSources = sourcesForLibrary(library);
  // Fetch a small batch concurrently so one slow manufacturer cannot consume
  // the entire scheduled run. Each source still receives its own failure state.
  for (let offset = 0; offset < officialSources.length; offset += 4) {
    const batch = officialSources.slice(offset, offset + 4);
    await Promise.allSettled(batch.map((source) => download(source.url)));
    for (const source of batch) {
    const previous = library.sources.find((entry) => entry.equipmentId === source.equipmentId);
    try {
      const bytes = await download(source.url);
      const contentHash = hash(bytes);
      const changed = Boolean(previous?.contentHash && previous.url === source.url && previous.contentHash !== contentHash);
      const pendingReview = Boolean(!changed && previous &&
        (previous.status === "review_required" || previous.candidate) &&
        previous.contentHash === contentHash && previous.url === source.url);
      let candidate: EquipmentSourceState["candidate"];
      let extractedFields: string[] | undefined;

      if (changed) {
        if (source.parser === "official_datasheet_extract") {
          const text = await pdfText(source.url, bytes);
          if (source.kind === "module") {
            const current = library.modules.find((entry) => entry.id === source.equipmentId);
            if (current) {
              const extraction = parseModuleDatasheetText(text, current);
              extractedFields = extraction.fields;
              const changedFields = extraction.fields.filter((field) =>
                different(current[field as keyof typeof current], extraction.patch[field])
              );
              if (changedFields.length > 0 && extraction.confidence >= 0.55) {
                const profile = pvModuleProfileSchema.parse({
                  ...current,
                  ...extraction.patch,
                  revision: current.revision + 1,
                  verification: "review_required",
                  source: { ...current.source, checkedAt, contentHash },
                });
                candidate = {
                  kind: "module",
                  confidence: extraction.confidence,
                  extractedAt: checkedAt,
                  changedFields,
                  profile,
                };
              }
            }
          } else {
            const current = library.inverters.find((entry) => entry.id === source.equipmentId);
            if (current) {
              const extraction = parseInverterDatasheetText(text, current);
              extractedFields = extraction.fields;
              const changedFields = extraction.fields.filter((field) =>
                different(current[field as keyof typeof current], extraction.patch[field])
              );
              if (changedFields.length > 0 && extraction.confidence >= 0.55) {
                const profile = inverterProfileSchema.parse({
                  ...current,
                  ...extraction.patch,
                  revision: current.revision + 1,
                  verification: "review_required",
                  source: { ...current.source, checkedAt, contentHash },
                });
                candidate = {
                  kind: "inverter",
                  confidence: extraction.confidence,
                  extractedAt: checkedAt,
                  changedFields,
                  profile,
                };
              }
            }
          }
        }
      } else if (!pendingReview) {
        library = {
          ...library,
          modules: library.modules.map((entry) =>
            source.kind === "module" && entry.id === source.equipmentId
              ? { ...entry, source: { ...entry.source, checkedAt, contentHash } }
              : entry
          ),
          inverters: library.inverters.map((entry) =>
            source.kind === "inverter" && entry.id === source.equipmentId
              ? { ...entry, source: { ...entry.source, checkedAt, contentHash } }
              : entry
          ),
        };
      }

      states.push({
        equipmentId: source.equipmentId,
        url: source.url,
        checkedAt,
        contentHash,
        status: pendingReview || changed ? "review_required" : "current",
        message:
          pendingReview
            ? previous?.message
            : changed
            ? candidate
              ? `Official source changed; ${candidate.changedFields.length} extracted engineering field(s) quarantined for approval.`
              : "Official source changed; no high-confidence electrical revision was auto-applied."
            : undefined,
        parserVersion: source.parser === "official_datasheet_extract" ? EQUIPMENT_DATASHEET_PARSER_VERSION : undefined,
        extractedFields: pendingReview ? previous?.extractedFields : extractedFields,
        candidate: pendingReview ? previous?.candidate : candidate,
      });
    } catch (error) {
      states.push({
        equipmentId: source.equipmentId,
        url: source.url,
        checkedAt,
        contentHash: previous?.contentHash,
        status: "fetch_failed",
        message: error instanceof Error ? error.message.slice(0, 500) : "Fetch failed",
        candidate: previous?.candidate,
        extractedFields: previous?.extractedFields,
      });
    }
    }
  }

  return equipmentLibrarySchema.parse({
    ...library,
    revision: library.revision + 1,
    sources: states,
    lastSyncedAt: checkedAt,
  });
}
