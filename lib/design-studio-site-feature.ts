import area from "@turf/area";
import bearing from "@turf/bearing";
import destination from "@turf/destination";
import length from "@turf/length";
import { lineString, polygon } from "@turf/helpers";
import { z } from "zod";

const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const base = z.object({
  id: z.string().max(120),
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
  text: z.string().trim().min(1).max(160),
});

export const siteFeatureSchema = z.union([
  base.extend({ kind: z.literal("point").optional() }),
  base.extend({ kind: z.literal("line"), vertices: z.array(coordinate).min(2).max(200),
    lightSpacingM: z.number().min(0.5).max(100).optional(),
    measuredMetres: z.number().positive().max(100_000).optional() }),
  base.extend({ kind: z.literal("area"), vertices: z.array(coordinate).min(3).max(200),
    measuredSquareFeet: z.number().positive().max(100_000_000).optional() }),
]);
export type SiteFeature = z.infer<typeof siteFeatureSchema>;
export type SiteCoordinate = z.infer<typeof coordinate>;

export function measureSiteFeature(feature: SiteFeature) {
  if (feature.kind === "line") return { metres: length(lineString(feature.vertices), { units: "meters" }) };
  if (feature.kind === "area") {
    const ring = [...feature.vertices, feature.vertices[0]!];
    return { squareFeet: area(polygon([ring])) * 10.7639 };
  }
  return {};
}

/** Starts at the first vertex and carries remaining distance through corners. */
export function siteFeatureLights(feature: SiteFeature): SiteCoordinate[] {
  if (feature.kind !== "line" || !feature.lightSpacingM) return [];
  const markers: SiteCoordinate[] = [feature.vertices[0]!];
  let remaining = feature.lightSpacingM;
  for (let index = 1; index < feature.vertices.length && markers.length < 500; index += 1) {
    const start = feature.vertices[index - 1]!;
    const end = feature.vertices[index]!;
    const distance = length(lineString([start, end]), { units: "meters" });
    while (remaining <= distance + 1e-6 && markers.length < 500) {
      const coordinates = destination(start, Math.min(remaining, distance), bearing(start, end), { units: "meters" }).geometry.coordinates;
      markers.push([coordinates[0]!, coordinates[1]!]);
      remaining += feature.lightSpacingM;
    }
    remaining -= distance;
  }
  return markers;
}
