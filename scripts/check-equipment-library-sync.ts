import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BUILT_IN_EQUIPMENT_LIBRARY, equipmentLibrarySchema, setEquipmentAvailability } from "@/lib/equipment-library";
import { syncOfficialEquipmentLibrary } from "@/lib/equipment-library-sync";

const profile = BUILT_IN_EQUIPMENT_LIBRARY.inverters.find((entry) => entry.id === "polycab-psit-20k-sm4") ??
  (() => { throw new Error("Polycab catalogue profile is required"); })();
assert.ok(profile.source.url, "Polycab catalogue source is required");
const bytes = Buffer.alloc(128, 65);
const contentHash = createHash("sha256").update(bytes).digest("hex");
const candidate = {
  kind: "inverter" as const,
  confidence: 0.9,
  extractedAt: "2026-01-01T00:00:00.000Z",
  changedFields: ["mpptMaxV"],
  profile: { ...profile, mpptMaxV: 950, revision: profile.revision + 1 },
};
const initial = equipmentLibrarySchema.parse({
  schemaVersion: 1,
  revision: 1,
  modules: [],
  inverters: [profile],
  sources: [{
    equipmentId: profile.id,
    url: profile.source.url,
    checkedAt: "2026-01-01T00:00:00.000Z",
    contentHash,
    status: "review_required",
    message: "Official change needs review",
    candidate,
  }],
  lastSyncedAt: null,
});

const originalFetch = globalThis.fetch;
let failCatalogue = false;
globalThis.fetch = async (input) => {
  if (failCatalogue && String(input) === profile.source.url) throw new Error("offline");
  return new Response(bytes, { status: 200, headers: { "content-type": "application/pdf" } });
};

async function main() {
try {
  const tracked = setEquipmentAvailability(initial, profile.id, {
    status: "discontinued", evidenceUrl: profile.source.url!, note: "Test evidence",
  });
  const synced = await syncOfficialEquipmentLibrary(tracked);
  assert.equal(synced.sources.find((entry) => entry.equipmentId === profile.id)?.status, "review_required");
  assert.ok(synced.sources.find((entry) => entry.equipmentId === profile.id)?.candidate);
  assert.equal(synced.inverters[0].mpptMaxV, profile.mpptMaxV, "Unapproved electrical change was applied");

  failCatalogue = true;
  const failed = await syncOfficialEquipmentLibrary(synced);
  assert.equal(failed.sources.find((entry) => entry.equipmentId === profile.id)?.status, "fetch_failed");
  assert.ok(failed.sources.find((entry) => entry.equipmentId === profile.id)?.candidate);

  failCatalogue = false;
  const recovered = await syncOfficialEquipmentLibrary(failed);
  assert.equal(recovered.sources.find((entry) => entry.equipmentId === profile.id)?.status, "review_required");
  assert.ok(recovered.sources.find((entry) => entry.equipmentId === profile.id)?.candidate);
  assert.deepEqual(recovered.availability, tracked.availability, "Source checks must not overwrite model availability");
  console.log("Equipment library sync preserves pending review across runs and source failure.");
} finally {
  globalThis.fetch = originalFetch;
}
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
