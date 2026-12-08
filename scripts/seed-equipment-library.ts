import { BUILT_IN_EQUIPMENT_LIBRARY } from "@/lib/equipment-library";
import { saveEquipmentLibrary } from "@/lib/equipment-library-store";
import { createSupabaseAdmin } from "@/lib/supabase-admin";

async function main() {
  const client = createSupabaseAdmin();
  if (!client) throw new Error("Supabase service role is not configured.");
  const { data, error } = await client
    .from("equipment_engineering_libraries")
    .select("scope_key")
    .eq("scope_key", "global")
    .maybeSingle();
  if (error) throw new Error(`Catalog storage is unavailable: ${error.message}`);
  if (data) {
    console.log("Equipment catalog already exists; existing review state was preserved.");
    return;
  }
  if (!(await saveEquipmentLibrary(BUILT_IN_EQUIPMENT_LIBRARY, null))) {
    throw new Error("Equipment catalog could not be seeded.");
  }
  console.log(`Seeded equipment catalog with ${BUILT_IN_EQUIPMENT_LIBRARY.modules.length} modules and ${BUILT_IN_EQUIPMENT_LIBRARY.inverters.length} inverters.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
