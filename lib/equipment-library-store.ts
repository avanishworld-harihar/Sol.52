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
    pendingInverters: [...new Map(
      [...library.pendingInverters, ...BUILT_IN_EQUIPMENT_LIBRARY.pendingInverters].map((entry) => [entry.model, entry])
    ).values()],
  });
}

export async function getEquipmentLibrary(options?: { requirePersistence?: boolean }): Promise<EquipmentLibrary> {
  const client = createSupabaseAdmin();
  if (!client) {
    if (options?.requirePersistence) throw new Error("Equipment library storage is not configured.");
    return BUILT_IN_EQUIPMENT_LIBRARY;
  }
  const { data, error } = await client
    .from("equipment_engineering_libraries")
    .select("scope_key, catalog, updated_at")
    .eq("scope_key", GLOBAL_SCOPE)
    .maybeSingle();
  if (error) {
    if (options?.requirePersistence) throw new Error(`Equipment library fetch failed: ${error.message}`);
    console.warn("[equipment-library] fetch failed:", error.message);
    return BUILT_IN_EQUIPMENT_LIBRARY;
  }
  if (!data) return BUILT_IN_EQUIPMENT_LIBRARY;
  const parsed = equipmentLibrarySchema.safeParse((data as LibraryRow).catalog);
  if (!parsed.success && options?.requirePersistence) {
    throw new Error("Stored equipment library is invalid; scheduled sync will not overwrite it.");
  }
  return parsed.success ? withBuiltInDefaults(parsed.data) : BUILT_IN_EQUIPMENT_LIBRARY;
}

export async function saveEquipmentLibrary(library: EquipmentLibrary): Promise<boolean> {
  const client = createSupabaseAdmin();
  if (!client) return false;
  const catalog = equipmentLibrarySchema.parse(library);
  const { error } = await client.from("equipment_engineering_libraries").upsert(
    {
      scope_key: GLOBAL_SCOPE,
      catalog,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "scope_key" }
  );
  if (error) {
    console.warn("[equipment-library] save failed:", error.message);
    return false;
  }
  return true;
}
