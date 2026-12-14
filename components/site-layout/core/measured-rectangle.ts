import bearing from "@turf/bearing";
import destination from "@turf/destination";
import type { SiteCoordinate } from "@/lib/design-studio-site-feature";

const METRES_PER_FOOT = 0.3048;

export type RectangleDimensions = {
  unit: "m" | "ft";
  length: string;
  width: string;
};

export const EMPTY_RECTANGLE_DIMENSIONS: RectangleDimensions = { unit: "m", length: "", width: "" };

export function convertRectangleUnits(
  dimensions: RectangleDimensions,
  unit: RectangleDimensions["unit"]
): RectangleDimensions {
  if (unit === dimensions.unit) return dimensions;
  const scale = unit === "m" ? METRES_PER_FOOT : 1 / METRES_PER_FOOT;
  const convert = (value: string) => value === "" ? "" : String(Number((Number(value) * scale).toFixed(6)));
  return { unit, length: convert(dimensions.length), width: convert(dimensions.width) };
}

/** The first click anchors the rectangle, the next two set its direction and side. */
export function buildMeasuredRectangle(
  points: readonly SiteCoordinate[],
  dimensions: RectangleDimensions
): SiteCoordinate[] | null {
  const [anchor, direction, side] = points;
  const scale = dimensions.unit === "ft" ? METRES_PER_FOOT : 1;
  const length = Number(dimensions.length) * scale;
  const width = Number(dimensions.width) * scale;
  if (!anchor || !direction || !side || !Number.isFinite(length) || !Number.isFinite(width) ||
    length <= 0 || width <= 0 || (anchor[0] === direction[0] && anchor[1] === direction[1])) return null;

  const heading = bearing(anchor, direction);
  const sideOffset = Math.sin((bearing(anchor, side) - heading) * Math.PI / 180);
  if (Math.abs(sideOffset) < 1e-6) return null;
  const across = heading + Math.sign(sideOffset) * 90;
  const move = (from: SiteCoordinate, metres: number, bearingDeg: number): SiteCoordinate => {
    const [lng, lat] = destination(from, metres / 1_000, bearingDeg).geometry.coordinates;
    return [lng!, lat!];
  };
  const farEnd = move(anchor, length, heading);
  return [anchor, farEnd, move(farEnd, width, across), move(anchor, width, across)];
}
