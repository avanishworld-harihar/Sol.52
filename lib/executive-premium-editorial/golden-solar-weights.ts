import "server-only";

import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { roofGeometrySchema } from "@/lib/site-layout";

/** Location input for the generation forecast. The panel layout stays out of Golden. */
export async function getGoldenSolarWeights(organizationId: string, leadId: string) {
  const client = createSupabaseAdmin();
  if (!client) return;

  const { data: projects } = await client.from("projects").select("id")
    .eq("organization_id", organizationId).eq("lead_id", leadId).limit(2);
  if (projects?.length !== 1) return;

  const { data: site } = await client.from("project_site_layouts").select("roof_geojson")
    .eq("organization_id", organizationId).eq("project_id", projects[0].id)
    .eq("is_current", true).not("share_token", "is", null).maybeSingle();
  const roof = roofGeometrySchema.safeParse(site?.roof_geojson);
  if (!roof.success) return;

  const [longitude, latitude] = roof.data.type === "Polygon"
    ? roof.data.coordinates[0][0] : roof.data.coordinates[0][0][0];

  // Regional cells provide the seasonal estimate without sending exact project coordinates.
  const url = new URL("https://re.jrc.ec.europa.eu/api/v5_3/MRcalc");
  url.search = new URLSearchParams({
    lat: (Math.round(latitude * 4) / 4).toFixed(2),
    lon: (Math.round(longitude * 4) / 4).toFixed(2),
    horirrad: "1", startyear: "2014", endyear: "2023", outputformat: "json",
  }).toString();
  try {
    const response = await fetch(url, {
      next: { revalidate: 30 * 24 * 60 * 60 },
      signal: AbortSignal.timeout(2_500),
    });
    if (!response.ok) return;
    const payload = await response.json() as { outputs?: { monthly?: { month: number; "H(h)_m": number }[] } };
    if (!Array.isArray(payload.outputs?.monthly)) return;
    const buckets = Array.from({ length: 12 }, () => ({ sum: 0, count: 0 }));
    for (const row of payload.outputs.monthly) {
      const bucket = buckets[row.month - 1];
      const irradiation = row["H(h)_m"];
      if (!bucket || !Number.isFinite(irradiation) || irradiation < 0) continue;
      bucket.sum += irradiation;
      bucket.count += 1;
    }
    if (buckets.some(({ count }) => count !== 10) || !buckets.some(({ sum }) => sum > 0)) return;
    return buckets.map(({ sum, count }) => sum / count);
  } catch {
    return;
  }
}
