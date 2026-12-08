import {
  BUILT_IN_EQUIPMENT_LIBRARY,
  equipmentLibrarySchema,
  type EquipmentLibrary,
} from "@/lib/equipment-library";
import { createSupabaseAdmin } from "@/lib/supabase-admin";

const GLOBAL_SCOPE = "global";

type LibraryRow = {
  scope_key: string;
  catalog: unknown;
  updated_at: string;
};

function withBuiltInDefaults(library: EquipmentLibrary): EquipmentLibrary {
  const modules = new Map(BUILT_IN_EQUIPMENT_LIBRARY.modules.map((entry) => [entry.id, entry]));
  const inverters = new Map(BUILT_IN_EQUIPMENT_LIBRARY.inverters.map((entry) => [entry.id, entry]));
  // A newer manufacturer-backed built-in revision replaces an older unverified
  // envelope, while an explicitly reviewed/verified persisted model still wins.
  library.modules.forEach((entry) => {
    const builtIn = modules.get(entry.id);
    if (!builtIn || entry.verification === "verified" || entry.revision >= builtIn.revision) {
      modules.set(entry.id, {
        ...entry,
        iscTempCoeffPctC: entry.iscTempCoeffPctC ??
          (entry.source.url === builtIn?.source.url ? builtIn?.iscTempCoeffPctC : undefined),
      });
    }
  });
  library.inverters.forEach((entry) => {
    if (entry.source.kind === "design_envelope") return;
    const builtIn = inverters.get(entry.id);
    if (!builtIn || entry.revision > builtIn.revision ||
        (entry.revision === builtIn.revision && entry.verification === "verified")) {
      inverters.set(entry.id, entry);
    }
  });
  return equipmentLibrarySchema.parse({
    ...library,
    revision: Math.max(library.revision, BUILT_IN_EQUIPMENT_LIBRARY.revision),
    modules: [...modules.values()],
    inverters: [...inverters.values()],
    availability: { ...BUILT_IN_EQUIPMENT_LIBRARY.availability, ...library.availability },
    pendingInverters: [...new Map(
      [...library.pendingInverters, ...BUILT_IN_EQUIPMENT_LIBRARY.pendingInverters].map((entry) => [entry.model, entry])
    ).values()],
  });
}

async function readEquipmentLibrary(requirePersistence: boolean): Promise<{ library: EquipmentLibrary; updatedAt: string | null }> {
  const defaults = { library: BUILT_IN_EQUIPMENT_LIBRARY, updatedAt: null };
  const client = createSupabaseAdmin();
  if (!client) {
    if (requirePersistence) throw new Error("Equipment library storage is not configured.");
    return defaults;
  }
  const { data, error } = await client
    .from("equipment_engineering_libraries")
    .select("scope_key, catalog, updated_at")
    .eq("scope_key", GLOBAL_SCOPE)
    .maybeSingle();
  if (error) {
    if (requirePersistence) throw new Error(`Equipment library fetch failed: ${error.message}`);
    console.warn("[equipment-library] fetch failed:", error.message);
    return defaults;
  }
  if (!data) return defaults;
  const row = data as LibraryRow;
  const parsed = equipmentLibrarySchema.safeParse(row.catalog);
  if (!parsed.success && requirePersistence) {
    throw new Error("Stored equipment library is invalid; scheduled sync will not overwrite it.");
  }
  return parsed.success ? { library: withBuiltInDefaults(parsed.data), updatedAt: row.updated_at } : defaults;
}

export async function getEquipmentLibrary(): Promise<EquipmentLibrary> {
  return (await readEquipmentLibrary(false)).library;
}

export function getEquipmentLibraryForUpdate() {
  return readEquipmentLibrary(true);
}

export async function saveEquipmentLibrary(library: EquipmentLibrary, expectedUpdatedAt: string | null): Promise<boolean> {
  const client = createSupabaseAdmin();
  if (!client) return false;
  const catalog = equipmentLibrarySchema.parse(library);
  const table = client.from("equipment_engineering_libraries");
  const updated_at = new Date(Math.max(Date.now(), expectedUpdatedAt ? Date.parse(expectedUpdatedAt) + 1 : 0)).toISOString();
  const write = expectedUpdatedAt == null
    ? table.insert({ scope_key: GLOBAL_SCOPE, catalog, updated_at })
    : table.update({ catalog, updated_at }).eq("scope_key", GLOBAL_SCOPE).eq("updated_at", expectedUpdatedAt);
  const { data, error } = await write.select("scope_key").maybeSingle();
  if (error) {
    console.warn("[equipment-library] save failed:", error.message);
    return false;
  }
  return Boolean(data);
}
