"use client";

import { ArrowLeft, LocateFixed, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { loadGoogleMaps } from "@/lib/google-maps-loader";
import { centerSatelliteMapOnGps, parseLatLngText, parseSeparateLatLng } from "@/lib/site-layout-gps";

type ProjectLocation = {
  official_name: string | null;
  lead_name: string | null;
  lead_id?: string | null;
  design_customer_id?: string | null;
  dashboard_visible?: boolean;
  site_lat: number | null;
  site_lng: number | null;
};

const MAP_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";
const INDIA_CENTER = { lat: 20.5937, lng: 78.9629 };
const MAP_MAX_ZOOM = 22;

async function readLocation<T>(url: string, signal: AbortSignal, timeout: number): Promise<T | null> {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    });
    if (!response.ok) return null;
    const result = (await response.json()) as { ok: boolean; data?: T | null };
    return result.ok ? result.data ?? null : null;
  } catch {
    return null;
  }
}

function coordinatePair(lat: number | null | undefined, lng: number | null | undefined) {
  const point = parseSeparateLatLng(String(lat ?? ""), String(lng ?? ""));
  return point ? { lat: point.lat, lng: point.lng } : null;
}

export function DesignStudioMapWorkspace({ projectId }: { projectId: string }) {
  const projectPath = `/projects/${encodeURIComponent(projectId)}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const [project, setProject] = useState<ProjectLocation | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [query, setQuery] = useState("");
  const [findingLocation, setFindingLocation] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const container = containerRef.current;
    const url = `/api${projectPath}`;
    setLoadError("");

    void (async () => {
      const [projectData, survey, layout] = await Promise.all([
        readLocation<ProjectLocation>(url, signal, 15_000),
        readLocation<{ gps_lat: number | null; gps_lng: number | null }>(`${url}/survey`, signal, 5_000),
        readLocation<{ center_lat: number | null; center_lng: number | null }>(`${url}/site-layout`, signal, 5_000),
      ]);
      if (signal.aborted || !container) return;
      if (!projectData) {
        setLoadError("Could not load the project.");
        return;
      }
      setProject(projectData);
      if (!MAP_KEY) {
        setLoadError("The Google Maps API key is missing.");
        return;
      }

      try {
        const maps = await loadGoogleMaps(MAP_KEY);
        if (signal.aborted) return;
        const site = coordinatePair(layout?.center_lat, layout?.center_lng)
          ?? coordinatePair(survey?.gps_lat, survey?.gps_lng)
          ?? coordinatePair(projectData.site_lat, projectData.site_lng);
        mapRef.current = new maps.Map(container, {
          center: site ?? INDIA_CENTER,
          zoom: site ? 21 : 5,
          mapTypeId: maps.MapTypeId.HYBRID,
          minZoom: 3,
          maxZoom: MAP_MAX_ZOOM,
          gestureHandling: "greedy",
          streetViewControl: false,
          scaleControl: true,
          mapTypeControlOptions: { style: maps.MapTypeControlStyle.DROPDOWN_MENU },
        });
        setReady(true);
      } catch (error) {
        if (!signal.aborted) {
          setLoadError(error instanceof Error ? error.message : "Could not load Google Maps.");
        }
      }
    })();

    return () => {
      controller.abort();
      markerRef.current?.setMap(null);
      markerRef.current = null;
      if (mapRef.current) google.maps.event.clearInstanceListeners(mapRef.current);
      mapRef.current = null;
      container?.replaceChildren();
    };
  }, [attempt, projectPath]);

  function showGpsPoint(map: google.maps.Map, point: google.maps.LatLngLiteral) {
    markerRef.current?.setMap(null);
    const marker = new google.maps.Marker({ map, position: point, title: "GPS location", clickable: false });
    markerRef.current = marker;
    void centerSatelliteMapOnGps(map, point, MAP_MAX_ZOOM, () =>
      mapRef.current === map && markerRef.current === marker
    );
  }

  async function searchLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const map = mapRef.current;
    const address = query.trim();
    if (!map || !address || findingLocation) return;
    setLocationError("");

    const looksLikeCoordinates = /^lat(?:itude)?\b/i.test(address)
      || /^-?\d+(?:\.\d+)?[,;\s]+-?\d+(?:\.\d+)?$/.test(address);
    if (looksLikeCoordinates) {
      const point = parseLatLngText(address);
      if (point) showGpsPoint(map, point);
      else setLocationError("Enter valid latitude and longitude.");
      return;
    }

    setFindingLocation(true);
    try {
      const { results } = await new google.maps.Geocoder().geocode({ address, region: "IN" });
      if (mapRef.current !== map) return;
      const location = results[0]?.geometry.location;
      if (!location) throw new Error("Location not found.");
      markerRef.current?.setMap(null);
      markerRef.current = null;
      map.setCenter(location);
      map.setZoom(20);
    } catch {
      if (mapRef.current === map) setLocationError("Address not found. Check the address or enter GPS coordinates.");
    } finally {
      if (mapRef.current === map) setFindingLocation(false);
    }
  }

  function locateMe() {
    const map = mapRef.current;
    if (!map || findingLocation) return;
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError("GPS is unavailable on this device.");
      return;
    }

    setFindingLocation(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (mapRef.current !== map) return;
        showGpsPoint(map, { lat: coords.latitude, lng: coords.longitude });
        setFindingLocation(false);
      },
      () => {
        if (mapRef.current !== map) return;
        setLocationError("Could not get your current location.");
        setFindingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  const customerId = project?.lead_id ?? project?.design_customer_id;
  const customerWorkspace = customerId && project?.dashboard_visible === false;
  return (
    <main className="flex h-full min-h-0 flex-col bg-background">
      <header className="shrink-0 space-y-2 border-b px-3 py-2 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={customerWorkspace ? `/customers/${encodeURIComponent(customerId)}` : `${projectPath}?tab=design`}>
              <ArrowLeft className="h-4 w-4" /> {customerWorkspace ? "Customer" : "Project"}
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm font-semibold">Design Studio</h1>
            {project && <p className="truncate text-xs text-muted-foreground">{project.official_name || project.lead_name || "Project"}</p>}
          </div>
          <form className="flex w-full gap-2 sm:w-auto" onSubmit={searchLocation}>
            <input
              aria-label="Address or GPS coordinates"
              placeholder="Address or GPS coordinates"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm sm:w-56"
            />
            <Button type="submit" size="sm" disabled={!ready || findingLocation || !query.trim()}>
              <Search className="h-4 w-4" /> Search
            </Button>
            <Button type="button" variant="outline" size="sm" className="w-9 px-0" aria-label="Use current GPS" title="Use current GPS" disabled={!ready || findingLocation} onClick={locateMe}>
              <LocateFixed className="h-4 w-4" />
            </Button>
          </form>
        </div>
        {findingLocation && <p role="status" className="text-xs text-muted-foreground">Finding location…</p>}
        {locationError && <p role="alert" className="text-xs text-destructive">{locationError}</p>}
      </header>
      <section aria-label="Site map" className="relative min-h-0 flex-1 bg-muted">
        <div ref={containerRef} className="absolute inset-0" />
        {!ready && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-sm">
            {loadError ? (
              <>
                <p role="alert">{loadError}</p>
                {(!project || MAP_KEY) && <Button size="sm" onClick={() => setAttempt((value) => value + 1)}>Retry</Button>}
              </>
            ) : <p role="status">Loading map…</p>}
          </div>
        )}
      </section>
    </main>
  );
}
