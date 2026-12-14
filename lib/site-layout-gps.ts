/**
 * Design Studio — parse GPS from pasted text / GPS Map Camera stamps / photo EXIF.
 */

import exifr from "exifr";

export type SiteGpsPoint = {
  lat: number;
  lng: number;
  source: "paste" | "exif" | "stamp";
};

function isValidLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/** Accepts "24.57, 80.83" or "Lat 24.576354, Long 80.836641" (GPS Map Camera stamp). */
export function parseLatLngText(raw: string): SiteGpsPoint | null {
  const text = raw.trim();
  if (!text) return null;

  const stamp = text.match(
    /\blat(?:itude)?\s*[:=]?\s*(-?\d+(?:\.\d+)?)(?:\s*\u00b0)?\s*[,;\s]+(?:long(?:itude)?|lng)\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i
  );
  if (stamp) {
    const lat = Number(stamp[1]);
    const lng = Number(stamp[2]);
    return isValidLatLng(lat, lng) ? { lat, lng, source: "stamp" } : null;
  }

  const pair = text.match(/(-?\d+(?:\.\d+)?)\s*[,;\s]+\s*(-?\d+(?:\.\d+)?)/);
  if (pair) {
    const a = Number(pair[1]);
    const b = Number(pair[2]);
    // Prefer lat,lng when first value looks like latitude (|lat|<=90).
    if (Math.abs(a) <= 90 && isValidLatLng(a, b)) return { lat: a, lng: b, source: "paste" };
    if (Math.abs(b) <= 90 && isValidLatLng(b, a)) return { lat: b, lng: a, source: "paste" };
  }

  return null;
}

export function parseSeparateLatLng(latRaw: string, lngRaw: string): SiteGpsPoint | null {
  const latText = latRaw.trim();
  const lngText = lngRaw.trim();
  if (!latText || !lngText) return null;
  const lat = Number(latText);
  const lng = Number(lngText);
  if (!isValidLatLng(lat, lng)) return null;
  return { lat, lng, source: "paste" };
}

export async function centerSatelliteMapOnGps(
  map: google.maps.Map,
  point: google.maps.LatLngLiteral,
  maxStudioZoom: number,
  isCurrent: () => boolean,
): Promise<void> {
  map.setMapTypeId("satellite");
  map.setZoom(Math.min(20, maxStudioZoom));
  map.setCenter(point);
  const initialZoom = map.getZoom();

  try {
    const result = await new google.maps.MaxZoomService().getMaxZoomAtLatLng(point);
    const center = map.getCenter();
    // A late response must not override a newer GPS point or a user's camera adjustment.
    if (!center) return;
    const longitudeDelta = Math.abs(center.lng() - point.lng);
    if (!isCurrent() || map.getMapTypeId() !== "satellite" ||
      Math.abs(center.lat() - point.lat) > 1e-7 || Math.min(longitudeDelta, 360 - longitudeDelta) > 1e-7 ||
      map.getZoom() !== initialZoom || !Number.isFinite(result.zoom)) return;

    map.setZoom(Math.min(result.zoom, maxStudioZoom));
    map.setCenter(point);
  } catch {
    // Google can fail to report satellite coverage. The initial view and GPS pin remain usable.
  }
}

/** Read GPS from image EXIF (original GPS Map Camera files). WhatsApp often strips EXIF. */
export async function extractGpsFromImageFile(file: File): Promise<SiteGpsPoint | null> {
  try {
    const gps = (await exifr.gps(file)) as { latitude?: number; longitude?: number } | undefined;
    const lat = gps?.latitude;
    const lng = gps?.longitude;
    if (typeof lat === "number" && typeof lng === "number" && isValidLatLng(lat, lng)) {
      return { lat, lng, source: "exif" };
    }
  } catch {
    /* ignore — fall through */
  }
  return null;
}
