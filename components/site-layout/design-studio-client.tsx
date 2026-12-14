"use client";

import { opticalReleaseAction } from "./core/optical-gesture";
import { DesignStudioSitePreview } from "@/components/site-layout/design-studio-site-preview";
import { siteFeatureLights, siteFeatureSchema, type SiteCoordinate } from "@/lib/design-studio-site-feature";
import {
  AlertTriangle,
  ArrowLeft,
  Cloud,
  Compass,
  Crosshair,
  Focus,
  Grid2X2,
  ImagePlus,
  LocateFixed,
  Lock,
  Magnet,
  Map as MapIcon,
  MapPin,
  Layers,
  Minus,
  MousePointer2,
  Printer,
  Plus,
  Redo2,
  Copy,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Square,
  SquareStack,
  Sun,
  Type,
  Trash2,
  TriangleRight,
  Undo2,
  Unlock,
} from "lucide-react";
import { calculateStudioEquipment } from "@/lib/design-studio-equipment";
import { BUILT_IN_EQUIPMENT_LIBRARY, isEquipmentDiscontinued, type EquipmentLibrary } from "@/lib/equipment-library";
import { proposalInverterPhase } from "@/lib/equipment-engineering";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-center";
import { useDesignStudioMobileViewOnly } from "@/hooks/use-design-studio-mobile-view-only";
import {
  centerSatelliteMapOnGps,
  extractGpsFromImageFile,
  parseLatLngText,
  parseSeparateLatLng,
} from "@/lib/site-layout-gps";
import { loadGoogleMaps } from "@/lib/google-maps-loader";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { multiPolygon, point, polygon } from "@turf/helpers";
import {
  DEFAULT_PANEL_MODULE,
  PANEL_MODULE_CATALOG,
  mergePanelModuleCatalog,
  panelModuleBrands,
  panelModuleLabel,
  panelModulesForBrand,
  parseCapacityKwText,
  readCustomPanelModules,
  resolvePanelSpecFromProject,
} from "@/lib/panel-module-catalog";
import { recommendedTiltFromLatitude } from "@/lib/proposal-site-geo";
import {
  adviseRoofAzimuth,
  estimateDesignAnnualYield,
  moduleLengthForOrientationM,
  recommendedRowPitchM,
} from "@/lib/design-studio-engineering";
import {
  advisePackingForRoofType,
  resolveSafetyProfile,
  WALKWAY_SAFETY_PROFILES,
  type SafetyProfileId,
} from "@/lib/design-studio-safety-profiles";
import { evaluateEngineeringRules } from "@/lib/design-studio-engineering-rules";
import { estimateStringing } from "@/lib/design-studio-stringing";
import {
  analyzePanelShadows,
  buildSurveyShadowFields,
  defaultHeightDatum,
  DEFAULT_OBSTRUCTION_HEIGHT_FT,
  effectiveShadowHeightAboveRoofFt,
  obstructionHeightDatum,
  obstructionShadowPolygon,
  dateAtIst,
  shadeFillColor,
  SHADOW_SOLSTICE_PRESETS,
  type ShadowSampleId,
} from "@/lib/design-studio-shadow";
import { DesignStudioSldSchematic } from "@/components/site-layout/design-studio-sld-schematic";
import { DesignStudioSldSheetViewer } from "@/components/site-layout/design-studio-sld-sheet";
import { DesignStudioPackSheetViewer } from "@/components/site-layout/design-studio-pack-sheet";
import { DesignStudioModeBar } from "./design-studio-mode-bar";
import { DesignStudioMetricsStrip } from "./design-studio-metrics-strip";
import {
  inspectorModeForStudioTool,
  type DesignStudioInspectorMode,
} from "./design-studio-inspector-mode";
import { DesignStudioLayersInspector } from "./inspectors/layers-inspector";
import { RectangleDimensionsFields } from "./inspectors/rectangle-dimensions";
import { buildMeasuredRectangle, EMPTY_RECTANGLE_DIMENSIONS } from "./core/measured-rectangle";
import {
  DesignStudioLabelsInspector,
  type DesignStudioMapLabel,
} from "./inspectors/labels-inspector";
import { buildDesignStudioPackModel } from "@/lib/design-studio-pack-model";
import { buildDesignStudioSldModel } from "@/lib/design-studio-sld-model";
import type {
  PanelMountingType,
  PanelOrientation,
  PanelSpec,
  PlacedPanel,
  ProjectPanelLayout,
  SiteLoad,
} from "@/lib/panel-layout";
import {
  calculateRoofMetrics,
  normalizeRoofGeometry,
  normalizeRoofPolygon,
  polygonsToRoofGeometry,
  roofGeometryToPolygons,
} from "./core/geometry";
import {
  autoPackPanels,
  buildBuildablePolygons,
  validatePanelChanges,
  computePanelCoverageMetrics,
  createManualPanelAt,
  effectiveObstructionRadiusFt,
  estimateMaxDcCapacity,
  footprintCentroid,
  MIN_OBSTRUCTION_RADIUS_FT,
  rotatePlacedPanels,
  snapPanelMove,
  snapNewPanelFootprint,
  translateFootprint,
  type PanelPackMode,
} from "./core/panel-placement";
import {
  EMPTY_SITE_LAYOUT_STATE,
  siteLayoutReducer,
} from "./core/state";
import {
  clearSiteLayoutDraft,
  readSiteLayoutDraft,
  writeSiteLayoutDraft,
} from "@/lib/site-layout-draft";
import type {
  ProjectSiteLayout,
  RoofGeometry,
  RoofPolygon,
  SiteObstruction,
} from "@/lib/site-layout";

type ApiEnvelope<T> = { ok: boolean; data?: T; error?: string };

type ProjectSummary = {
  id: string;
  official_name: string | null;
  lead_name: string | null;
  lead_id?: string | null;
  design_customer_id?: string | null;
  dashboard_visible?: boolean;
  site_lat: number | null;
  site_lng: number | null;
  roof_type: string | null;
  capacity_kw: string | null;
  panel_brand: string | null;
};

type SurveySummary = {
  id: string;
  gps_lat: number | null;
  gps_lng: number | null;
  roof_type: string | null;
  proposed_capacity_kw: number | null;
  roof_height_ft: number | null;
  roof_area_sqft?: number | null;
};

type DesignSummary = {
  panel_watt: number | null;
  system_kw: number | null;
  panel_brand?: string | null;
};

type ObstructionType = SiteObstruction["type"];
type StudioTool = "select" | "place_panel" | "move_group";
/** null = no mode tool selected (idle). */
type StudioToolOrIdle = StudioTool | null;

const DEFAULT_CENTER: [number, number] = [78.9629, 20.5937];
/**
 * Google satellite for India often stops sharpening ~20–21 even if maxZoom is higher.
 * Optical CSS magnify starts at MAP_OPTICAL_FROM so rooftops can go much closer.
 */
const MAP_MAX_ZOOM = 22;
const MAP_OPTICAL_FROM = 19.5;
/** iPad/touch: take over pinch slightly earlier so Design magnify engages when tiles stall. */
const MAP_PINCH_OPTICAL_FROM = 19;
/** Roof always under panels (paint + hit-test). */
const ROOF_Z_INDEX = 0;
const PANEL_Z_INDEX = 6;
const PANEL_Z_INDEX_SELECTED = 8;
/** Optical magnify past useful satellite zoom — dense MP / India rooftops. */
const MAP_EXTRA_SCALE_MAX = 8;
const MAP_EXTRA_SCALE_STEP = 0.5;
const GPS_FOCUS_SCALE = 1.5;
const PANEL_HISTORY_LIMIT = 40;

const OBSTRUCTION_LABELS: Record<ObstructionType, string> = {
  water_tank: "Water tank",
  tree: "Tree",
  chimney: "Chimney",
  parapet: "Parapet",
  other: "Other",
};

/** Sensible default footprint radius so shading circles appear immediately. */
const DEFAULT_OBSTRUCTION_RADIUS_FT: Record<ObstructionType, number> = {
  water_tank: 3.5,
  tree: 10,
  chimney: 2,
  parapet: 1.5,
  other: 2,
};

const FT_TO_M = 0.3048;

/** Map colors — water tank yellow (realistic rooftop tank). */
const OBSTRUCTION_MAP_STYLE: Record<
  ObstructionType,
  { fill: string; stroke: string; keepOutFill: string; keepOutStroke: string; label: string }
> = {
  water_tank: {
    fill: "#facc15",
    stroke: "#a16207",
    keepOutFill: "#fde047",
    keepOutStroke: "#ca8a04",
    label: "#713f12",
  },
  tree: {
    fill: "#22c55e",
    stroke: "#14532d",
    keepOutFill: "#86efac",
    keepOutStroke: "#16a34a",
    label: "#ffffff",
  },
  chimney: {
    fill: "#78716c",
    stroke: "#292524",
    keepOutFill: "#a8a29e",
    keepOutStroke: "#57534e",
    label: "#ffffff",
  },
  parapet: {
    fill: "#94a3b8",
    stroke: "#334155",
    keepOutFill: "#cbd5e1",
    keepOutStroke: "#64748b",
    label: "#0f172a",
  },
  other: {
    fill: "#fb923c",
    stroke: "#9a3412",
    keepOutFill: "#fdba74",
    keepOutStroke: "#ea580c",
    label: "#ffffff",
  },
};

function metersPerPixelAt(latDeg: number, zoom: number): number {
  return (156543.03392 * Math.cos((latDeg * Math.PI) / 180)) / 2 ** zoom;
}

/** SymbolPath.CIRCLE scale ≈ screen-pixel radius; match real footprint at current zoom. */
function obstructionMarkerScalePx(radiusFt: number, latDeg: number, zoom: number): number {
  const radiusM = Math.max(0.25, radiusFt * FT_TO_M);
  const mpp = metersPerPixelAt(latDeg, Math.max(3, zoom));
  if (!Number.isFinite(mpp) || mpp <= 0) return 6;
  const px = radiusM / mpp;
  // Small enough to read as real size; floor keeps a drag target.
  return Math.max(4, Math.min(22, px * 0.92));
}
/** Click within this many screen pixels of the first corner closes the polygon. */
const SNAP_CLOSE_PX = 14;

/** Interior cell lines for a rectangular panel ring (4 corners). */
function panelCellLinePaths(
  ring: Array<{ lat: number; lng: number }>,
  cellCols = 4,
  cellRows = 6
): Array<Array<{ lat: number; lng: number }>> {
  if (ring.length < 4) return [];
  const a = ring[0]!;
  const b = ring[1]!;
  const c = ring[2]!;
  const d = ring[3]!;
  const lerp = (
    p: { lat: number; lng: number },
    q: { lat: number; lng: number },
    t: number
  ) => ({
    lat: p.lat + (q.lat - p.lat) * t,
    lng: p.lng + (q.lng - p.lng) * t,
  });
  const lines: Array<Array<{ lat: number; lng: number }>> = [];
  for (let i = 1; i < cellCols; i += 1) {
    const t = i / cellCols;
    lines.push([lerp(a, b, t), lerp(d, c, t)]);
  }
  for (let i = 1; i < cellRows; i += 1) {
    const t = i / cellRows;
    lines.push([lerp(a, d, t), lerp(b, c, t)]);
  }
  return lines;
}

const ROOF_TYPES = [
  { value: "", label: "Select roof type" },
  { value: "flat_rcc", label: "Flat RCC" },
  { value: "sloped_rcc", label: "Sloped RCC / terrace" },
  { value: "metal_sheet", label: "Metal shed" },
  { value: "tile", label: "Tile" },
  { value: "ground_mount", label: "Ground mount" },
  { value: "other", label: "Other" },
];

function normalizeRoofTypeKey(raw: string | null | undefined): string {
  const key = String(raw ?? "").trim().toLowerCase();
  if (!key) return "";
  if (key === "rcc" || key === "flat") return "flat_rcc";
  if (key === "terrace" || key === "sloped") return "sloped_rcc";
  if (key === "metal" || key === "tin" || key === "asbestos") return "metal_sheet";
  if (key === "ground") return "ground_mount";
  return key;
}

function newObstruction(
  type: ObstructionType,
  lng: number,
  lat: number
): SiteObstruction {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `obs-${Date.now()}`,
    type,
    lng,
    lat,
    height_ft: DEFAULT_OBSTRUCTION_HEIGHT_FT[type],
    height_datum: defaultHeightDatum(type),
    radius_ft: DEFAULT_OBSTRUCTION_RADIUS_FT[type],
    label: null,
  };
}

export function DesignStudioClient({ projectId }: { projectId: string }) {
  const toast = useToast();
  const mapRef = useRef<google.maps.Map | null>(null);
  const gpsMarkerRef = useRef<google.maps.Marker | null>(null);
  const roofPolygonRef = useRef<google.maps.Polygon | null>(null);
  const roofPolygonsRef = useRef<google.maps.Polygon[]>([]);
  const draftPolygonRef = useRef<google.maps.Polygon | null>(null);
  const draftLineRef = useRef<google.maps.Polyline | null>(null);
  const draftMarkersRef = useRef<google.maps.Marker[]>([]);
  /** Small custom corner handles — replaces huge Google editable vertices. */
  const roofEditMarkersRef = useRef<google.maps.Marker[]>([]);
  const refreshRoofEditMarkersRef = useRef<() => void>(() => {});
  const markersRef = useRef<google.maps.Marker[]>([]);
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const panelPolygonsRef = useRef<google.maps.Polygon[]>([]);
  const panelCellLinesRef = useRef<google.maps.Polyline[]>([]);
  const panelListenersRef = useRef<google.maps.MapsEventListener[]>([]);
  const shadowPolygonsRef = useRef<google.maps.Polygon[]>([]);
  const shadeByPanelIdRef = useRef<Map<string, number>>(new Map());
  /** Latest finish handler for map gestures (snap/double-click/right-click). */
  const finishDrawingRef = useRef<(() => void) | null>(null);
  /** Latest corner-delete handler for draft corner markers. */
  const draftCornerDeleteRef = useRef<((index: number) => void) | null>(null);
  const mapListenersRef = useRef<google.maps.MapsEventListener[]>([]);
  const roofListenersRef = useRef<google.maps.MapsEventListener[]>([]);
  const drawingPointsRef = useRef<google.maps.LatLngLiteral[]>([]);
  const drawingRedoRef = useRef<google.maps.LatLngLiteral[]>([]);
  const addObstructionRef = useRef<ObstructionType | null>(null);
  const initialRoofRef = useRef<RoofGeometry | null>(null);
  const initialCenterRef = useRef<[number, number]>(DEFAULT_CENTER);
  const currentRoofRef = useRef<RoofGeometry | null>(null);
  const undoStackRef = useRef<Array<RoofGeometry | null>>([]);
  const redoStackRef = useRef<Array<RoofGeometry | null>>([]);
  const panelUndoStackRef = useRef<PlacedPanel[][]>([]);
  const panelRedoStackRef = useRef<PlacedPanel[][]>([]);
  const placedPanelsRef = useRef<PlacedPanel[]>([]);
  const draggingPanelIdRef = useRef<string | null>(null);
  const groupDragStartRef = useRef<{
    primaryId: string;
    startCentroid: { lng: number; lat: number };
    footprints: Record<string, PlacedPanel["footprint_geojson"]>;
  } | null>(null);
  const selectedPanelIdsRef = useRef<string[]>([]);
  const snapEnabledRef = useRef(true);
  const panelSpecRef = useRef(DEFAULT_PANEL_MODULE);
  const panelOrientationRef = useRef<PanelOrientation>("portrait");
  const studioToolRef = useRef<StudioToolOrIdle>("select");
  const placePanelRef = useRef<((latLng: google.maps.LatLng) => void) | null>(null);
  const undoStudioRef = useRef<(() => void) | null>(null);
  const redoStudioRef = useRef<(() => void) | null>(null);
  const deleteSelectedPanelRef = useRef<(() => void) | null>(null);
  const clearStudioToolRef = useRef<(() => void) | null>(null);
  const setActiveStudioToolRef = useRef<((tool: StudioTool) => void) | null>(null);
  const activeRoofIndexRef = useRef(0);
  const drawingModeRef = useRef<"add" | "replace">("add");
  const applyingHistoryRef = useRef(false);
  const roofLockedRef = useRef(true);
  /** Shared click handler so clicks on the roof polygon also place obstructions / add points. */
  const studioClickRef = useRef<((latLng: google.maps.LatLng) => void) | null>(null);
  /** Projection helper for optical-magnify click remapping (CSS scale breaks Maps hit-test). */
  const projectionOverlayRef = useRef<google.maps.OverlayView | null>(null);
  const mapViewportElRef = useRef<HTMLElement | null>(null);
  const mapScaleWrapperRef = useRef<HTMLDivElement | null>(null);
  const opticalPointerRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startLayoutX: number;
    startLayoutY: number;
    moved: boolean;
    /** Empty-space drag pans the map under CSS optical magnify. */
    mapPan: boolean;
    roofCorner: { section: number; vertex: number } | null;
    panelDrag: {
      primaryId: string;
      footprints: Record<string, PlacedPanel["footprint_geojson"]>;
      ids: string[];
    } | null;
    /** Empty-press may clear selection on pointer up if never moved. */
    clearOnUp: boolean;
  } | null>(null);
  const opticalHitElRef = useRef<HTMLDivElement | null>(null);
  const opticalWindowListenersRef = useRef<{
    move: (event: PointerEvent) => void;
    up: (event: PointerEvent) => void;
  } | null>(null);
  /** Set when the map panel mounts — avoids init racing the loading spinner unmount. */
  const [mapContainerEl, setMapContainerEl] = useState<HTMLDivElement | null>(null);

  const [state, dispatch] = useReducer(siteLayoutReducer, EMPTY_SITE_LAYOUT_STATE);
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [survey, setSurvey] = useState<SurveySummary | null>(null);
  const [currentLayout, setCurrentLayout] = useState<ProjectSiteLayout | null>(null);
  const [roofType, setRoofType] = useState("");
  const [center, setCenter] = useState<[number, number]>(DEFAULT_CENTER);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [autoSave, setAutoSave] = useState(false);
  const [saveError, setSaveError] = useState("");
  const saveInFlight = useRef(false);
  const attemptedEdit = useRef("");
  const [mapReady, setMapReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [searching, setSearching] = useState(false);
  const [pendingObstruction, setPendingObstruction] = useState<ObstructionType | null>(null);
  const [latInput, setLatInput] = useState("");
  const [lngInput, setLngInput] = useState("");
  const [gpsPaste, setGpsPaste] = useState("");
  const [gpsBusy, setGpsBusy] = useState(false);
  const [drawingRoof, setDrawingRoof] = useState(false);
  const [roofRectangle, setRoofRectangle] = useState(EMPTY_RECTANGLE_DIMENSIONS);
  const [featureRectangle, setFeatureRectangle] = useState(EMPTY_RECTANGLE_DIMENSIONS);
  const [drawingPointCount, setDrawingPointCount] = useState(0);
  const [drawingMetrics, setDrawingMetrics] = useState<ReturnType<typeof calculateRoofMetrics> | null>(null);
  const [roofLocked, setRoofLocked] = useState(true);
  const [activeRoofIndex, setActiveRoofIndex] = useState(0);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [studioTool, setStudioTool] = useState<StudioToolOrIdle>("select");
  const [mapTypeId, setMapTypeId] = useState<"hybrid" | "satellite" | "roadmap">("hybrid");
  const [mapHeading, setMapHeading] = useState(0);
  const [panelSpec, setPanelSpec] = useState<PanelSpec>(DEFAULT_PANEL_MODULE);
  const [panelOrientation, setPanelOrientation] = useState<PanelOrientation>("portrait");
  const [panelSetbackFt, setPanelSetbackFt] = useState(1.5);
  const [panelWalkwayFt, setPanelWalkwayFt] = useState(2);
  const [obstructionClearanceFt, setObstructionClearanceFt] = useState(1.5);
  const [safetyProfileId, setSafetyProfileId] = useState<SafetyProfileId>("residential");
  const [panelTiltDeg, setPanelTiltDeg] = useState(() =>
    recommendedTiltFromLatitude(DEFAULT_CENTER[1])
  );
  /** When false, tilt follows site latitude as the map center moves. */
  const [tiltManual, setTiltManual] = useState(false);
  const [mountingType, setMountingType] = useState<PanelMountingType>("flush");
  const [placedPanels, setPlacedPanels] = useState<PlacedPanel[]>([]);
  const [selectedPanelIds, setSelectedPanelIds] = useState<string[]>([]);
  const [snapEnabled, setSnapEnabled] = useState(true);
  /** Optical zoom beyond Google tile max (1 = off). */
  const [mapExtraScale, setMapExtraScale] = useState(1);
  const mapExtraScaleRef = useRef(1);
  const zoomByRef = useRef<(delta: number) => void>(() => {});
  /** True while a 2-finger pinch is driving Design magnify (skip panel drag). */
  const pinchZoomActiveRef = useRef(false);
  const [mapViewportEl, setMapViewportEl] = useState<HTMLElement | null>(null);
  const [engineeringLibrary, setEngineeringLibrary] = useState<EquipmentLibrary>(BUILT_IN_EQUIPMENT_LIBRARY);
  const [inverterId, setInverterId] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/equipment-library", { signal: controller.signal })
      .then((response) => response.json())
      .then((result: ApiEnvelope<EquipmentLibrary>) => {
        if (result.ok && result.data) setEngineeringLibrary(result.data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const [moduleCatalog, setModuleCatalog] = useState<PanelSpec[]>(PANEL_MODULE_CATALOG);
  const [panelMetrics, setPanelMetrics] = useState({
    remainingAreaSqft: 0,
    coveragePct: 0,
  });
  const [panelDirty, setPanelDirty] = useState(false);
  const [packing, setPacking] = useState(false);
  const [currentPanelLayout, setCurrentPanelLayout] = useState<ProjectPanelLayout | null>(null);
  const [layoutVersions, setLayoutVersions] = useState<ProjectSiteLayout[]>([]);
  const [restoringVersion, setRestoringVersion] = useState(false);
  const [surveyConflictDismissed, setSurveyConflictDismissed] = useState(false);
  const [packMode, setPackMode] = useState<PanelPackMode>("target_kw");
  const [targetKw, setTargetKw] = useState<number>(5);
  const [maxCapacity, setMaxCapacity] = useState({ maxPanelCount: 0, maxDcCapacityKw: 0 });
  /** Phase 4 — shadow sample overlay (solstice presets, IST). */
  const [shadowEnabled, setShadowEnabled] = useState(true);
  const [shadowPresetId, setShadowPresetId] =
    useState<Exclude<ShadowSampleId, "custom">>("dec21-12");
  /** Fine hour on the selected solstice day (overrides preset hour). */
  const [shadowHourFine, setShadowHourFine] = useState<number | null>(null);
  const [customShadowDay, setCustomShadowDay] = useState("");
  const [customShadowTime, setCustomShadowTime] = useState("12:00");
  const [shadowScope, setShadowScope] = useState<"all" | "section">("all");
  /** Plant / terrace height above ground — shadow datum for AGL objects (trees). */
  const [plantRoofHeightFt, setPlantRoofHeightFt] = useState(0);
  /** String draft so iPad can clear "0" and type a new value (number inputs snap back otherwise). */
  const [plantRoofHeightText, setPlantRoofHeightText] = useState("0");
  const plantRoofHeightFocusedRef = useRef(false);
  /** Selected obstruction height / radius text drafts (same iPad edit fix). */
  const [obsHeightText, setObsHeightText] = useState("");
  const [obsRadiusText, setObsRadiusText] = useState("");
  const obsHeightFocusedRef = useRef(false);
  const obsRadiusFocusedRef = useRef(false);
  /** Phone: inspect + shadow checks only — no layout edits. */
  const mobileViewOnly = useDesignStudioMobileViewOnly();
  const mobileViewOnlyRef = useRef(mobileViewOnly);
  mobileViewOnlyRef.current = mobileViewOnly;
  /** Engineering SLD sheet v1 preview / print. */
  const [sldSheetOpen, setSldSheetOpen] = useState(false);
  /** Pixelmator-style right inspector context. */
  const [inspectorMode, setInspectorMode] = useState<DesignStudioInspectorMode>("locate");
  const [showPanelOverlays, setShowPanelOverlays] = useState(true);
  const [showObstructionOverlays, setShowObstructionOverlays] = useState(true);
  const [showShadowOverlays, setShowShadowOverlays] = useState(true);
  const [siteLoads, setSiteLoads] = useState<SiteLoad[]>([]);
  const [mapLabels, setMapLabels] = useState<DesignStudioMapLabel[]>([]);
  const [featureShape, setFeatureShape] = useState<"point" | "line" | "area">("point");
  const [featureMeasurement, setFeatureMeasurement] = useState("");
  const [featureSpacing, setFeatureSpacing] = useState("");
  const [featureVertices, setFeatureVertices] = useState<SiteCoordinate[]>([]);
  const featureShapeRef = useRef(featureShape);
  const [placingLabel, setPlacingLabel] = useState(false);
  const [labelDraftText, setLabelDraftText] = useState("");
  const placingLabelRef = useRef(false);
  const labelDraftTextRef = useRef("");
  const showPanelOverlaysRef = useRef(true);
  const showObstructionOverlaysRef = useRef(true);
  const showShadowOverlaysRef = useRef(true);
  const placementRef = useRef<((panels: PlacedPanel[], anchors: PlacedPanel[]) => PlacedPanel[] | null) | null>(null);
  const mapLabelsRef = useRef<DesignStudioMapLabel[]>([]);
  const labelMarkersRef = useRef<google.maps.Marker[]>([]);
  /** Phase 5 Design pack print preview. */
  const [designPackOpen, setDesignPackOpen] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const googleMapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [projectRes, surveyRes, layoutRes, panelRes, designsRes, catalogRes] =
          await Promise.all([
            fetch(`/api/projects/${projectId}`, { cache: "no-store" }),
            fetch(`/api/projects/${projectId}/survey`, { cache: "no-store" }),
            fetch(`/api/projects/${projectId}/site-layout`, { cache: "no-store" }),
            fetch(`/api/projects/${projectId}/panel-layout`, { cache: "no-store" }),
            fetch(`/api/projects/${projectId}/designs`, { cache: "no-store" }),
            fetch("/api/design-panel-catalog", { cache: "no-store" }),
          ]);
        const projectJson = (await projectRes.json()) as ApiEnvelope<ProjectSummary>;
        const surveyJson = (await surveyRes.json()) as ApiEnvelope<SurveySummary | null>;
        const layoutJson = (await layoutRes.json()) as ApiEnvelope<ProjectSiteLayout | null>;
        const panelJson = (await panelRes.json()) as ApiEnvelope<ProjectPanelLayout | null>;
        const designsJson = (await designsRes.json()) as ApiEnvelope<DesignSummary[]>;
        const catalogJson = (await catalogRes.json()) as ApiEnvelope<{
          orgModules?: PanelSpec[];
          verifiedModules?: PanelSpec[];
        }>;
        if (cancelled) return;
        if (!projectJson.ok || !projectJson.data) {
          throw new Error(projectJson.error || "Project could not be loaded.");
        }

        const loadedCatalog = mergePanelModuleCatalog(
          catalogJson.ok && Array.isArray(catalogJson.data?.orgModules)
            ? catalogJson.data.orgModules
            : [],
          [
            ...(catalogJson.ok && Array.isArray(catalogJson.data?.verifiedModules)
              ? catalogJson.data.verifiedModules
              : []),
            ...readCustomPanelModules(),
          ]
        );
        setModuleCatalog(loadedCatalog);

        setProject(projectJson.data);
        if (panelJson.ok) setInverterId(panelJson.data?.inverter_catalog_id ?? "");
        const surveyData = surveyJson.ok ? surveyJson.data ?? null : null;
        setSurvey(surveyData);
        setRoofType(
          normalizeRoofTypeKey(surveyData?.roof_type || projectJson.data.roof_type || "")
        );

        const latestDesign =
          designsJson.ok && Array.isArray(designsJson.data) ? designsJson.data[0] ?? null : null;

        const seededTarget =
          parseCapacityKwText(projectJson.data.capacity_kw) ??
          (surveyData?.proposed_capacity_kw != null && surveyData.proposed_capacity_kw > 0
            ? surveyData.proposed_capacity_kw
            : null) ??
          (latestDesign?.system_kw != null && latestDesign.system_kw > 0
            ? latestDesign.system_kw
            : null) ??
          5;
        setTargetKw(seededTarget);
        setPackMode("target_kw");

        if (panelJson.ok) setSiteLoads(panelJson.data?.site_loads ?? []);
        if (panelJson.ok && panelJson.data?.map_labels) setMapLabels(panelJson.data.map_labels);
        const layout = layoutJson.ok ? layoutJson.data ?? null : null;
        setCurrentLayout(layout);
        setSurveyConflictDismissed(false);
        try {
          const versionsRes = await fetch(
            `/api/projects/${encodeURIComponent(projectId)}/site-layout/versions`,
            { cache: "no-store" }
          );
          const versionsJson = (await versionsRes.json()) as ApiEnvelope<ProjectSiteLayout[]>;
          if (versionsJson.ok && Array.isArray(versionsJson.data)) {
            setLayoutVersions(versionsJson.data);
          }
        } catch {
          setLayoutVersions(layout ? [layout] : []);
        }
        let roof = layout ? normalizeRoofGeometry(layout.roof_geojson) : null;
        let obstructions = Array.isArray(layout?.obstructions_geojson)
          ? layout.obstructions_geojson
          : [];

        const localDraft = await readSiteLayoutDraft(projectId);
        const savedPanel = panelJson.ok ? panelJson.data ?? null : null;
        const draft = localDraft && ((!layout && !savedPanel) ||
          (localDraft.base_panel_layout_id === (savedPanel?.id ?? null) &&
           localDraft.base_site_layout_id === (layout?.id ?? null))) ? localDraft : null;
        if (draft?.roof) {
          roof = draft.roof;
          obstructions = draft.obstructions;
          setRoofType(
            normalizeRoofTypeKey(
              draft.roof_type || surveyData?.roof_type || projectJson.data.roof_type || ""
            )
          );
        }

        obstructions = obstructions.map((item) => ({
          ...item,
          radius_ft: item.radius_ft || effectiveObstructionRadiusFt(item),
          // Legacy saves used height 0 — apply type defaults so shadows cast.
          height_ft:
            (item.height_ft ?? 0) > 0
              ? item.height_ft
              : DEFAULT_OBSTRUCTION_HEIGHT_FT[item.type] ?? 5,
          height_datum: item.height_datum ?? defaultHeightDatum(item.type),
        }));

        const draftPlantH =
          typeof draft?.plant_roof_height_ft === "number" && draft.plant_roof_height_ft >= 0
            ? draft.plant_roof_height_ft
            : null;
        const surveyPlantH =
          surveyData?.roof_height_ft != null && surveyData.roof_height_ft >= 0
            ? surveyData.roof_height_ft
            : null;
        const nextPlantH = draftPlantH ?? surveyPlantH ?? 0;
        setPlantRoofHeightFt(nextPlantH);
        setPlantRoofHeightText(String(nextPlantH));

        setCurrentPanelLayout(savedPanel);
        if (savedPanel && !draft?.panels) {
          setPanelSpec(savedPanel.panel_spec);
          setPanelOrientation(
            savedPanel.orientation === "east_west"
              ? "east_west"
              : savedPanel.orientation === "landscape"
                ? "landscape"
                : "portrait"
          );
          if (typeof savedPanel.tilt_deg === "number" && Number.isFinite(savedPanel.tilt_deg)) {
            setPanelTiltDeg(Math.max(0, Math.min(60, Math.round(savedPanel.tilt_deg))));
            setTiltManual(true);
          }
          setPanelSetbackFt(savedPanel.setback_ft);
          if (savedPanel.obstruction_clearance_ft != null) setObstructionClearanceFt(savedPanel.obstruction_clearance_ft);
          if (typeof savedPanel.walkway_ft === "number") setPanelWalkwayFt(savedPanel.walkway_ft);
          setMountingType(savedPanel.mounting_type ?? "flush");
          setPlacedPanels(savedPanel.panels_geojson);
          setPanelMetrics({
            remainingAreaSqft: savedPanel.remaining_area_sqft,
            coveragePct: savedPanel.coverage_pct,
          });
          setPanelDirty(false);
          const placedKw =
            (savedPanel.panels_geojson.length * savedPanel.panel_spec.wattage) / 1000;
          if (placedKw > 0) setTargetKw(Number(placedKw.toFixed(2)));
        } else if (draft?.panels) {
          if (draft.site_loads) setSiteLoads(draft.site_loads);
          if (draft.inverter_catalog_id !== undefined) setInverterId(draft.inverter_catalog_id);
          if (draft.panel_spec) setPanelSpec(draft.panel_spec);
          if (
            draft.panel_orientation === "landscape" ||
            draft.panel_orientation === "portrait" ||
            draft.panel_orientation === "east_west"
          ) {
            setPanelOrientation(draft.panel_orientation);
          }
          if (typeof draft.panel_setback_ft === "number") setPanelSetbackFt(draft.panel_setback_ft);
          if (typeof draft.panel_walkway_ft === "number") setPanelWalkwayFt(draft.panel_walkway_ft);
          if (typeof draft.obstruction_clearance_ft === "number") {
            setObstructionClearanceFt(draft.obstruction_clearance_ft);
          }
          if (
            draft.safety_profile_id === "residential" ||
            draft.safety_profile_id === "commercial" ||
            draft.safety_profile_id === "industrial" ||
            draft.safety_profile_id === "custom"
          ) {
            setSafetyProfileId(draft.safety_profile_id);
          }
          if (Array.isArray(draft.map_labels)) {
            setMapLabels(
              draft.map_labels.filter(
                (l) =>
                  l &&
                  typeof l.id === "string" &&
                  typeof l.text === "string" &&
                  typeof l.lng === "number" &&
                  typeof l.lat === "number"
              )
            );
          }
          if (
            draft.mounting_type === "flush" ||
            draft.mounting_type === "elevated" ||
            draft.mounting_type === "ground_mount"
          ) {
            setMountingType(draft.mounting_type);
          }
          setPlacedPanels(draft.panels);
          setPanelMetrics({
            remainingAreaSqft: draft.panel_remaining_area_sqft ?? 0,
            coveragePct: draft.panel_coverage_pct ?? 0,
          });
          setPanelDirty(true);
        } else {
          setPanelSpec(
            resolvePanelSpecFromProject({
              panelWatt: latestDesign?.panel_watt,
              panelBrand: projectJson.data.panel_brand ?? latestDesign?.panel_brand,
              catalog: loadedCatalog,
            })
          );
        }

        const nextCenter: [number, number] = [
          layout?.center_lng ??
            draft?.center_lng ??
            surveyData?.gps_lng ??
            projectJson.data.site_lng ??
            DEFAULT_CENTER[0],
          layout?.center_lat ??
            draft?.center_lat ??
            surveyData?.gps_lat ??
            projectJson.data.site_lat ??
            DEFAULT_CENTER[1],
        ];
        setCenter(nextCenter);
        initialCenterRef.current = nextCenter;

        const suggestedTilt = recommendedTiltFromLatitude(nextCenter[1]);
        if (savedPanel && savedPanel.tilt_deg > 0) {
          setPanelTiltDeg(savedPanel.tilt_deg);
          setTiltManual(true);
        } else if (
          !savedPanel &&
          typeof draft?.panel_tilt_deg === "number" &&
          draft.panel_tilt_deg > 0
        ) {
          setPanelTiltDeg(draft.panel_tilt_deg);
          setTiltManual(true);
        } else {
          setPanelTiltDeg(suggestedTilt);
          setTiltManual(false);
        }

        initialRoofRef.current = roof;
        currentRoofRef.current = roof;
        activeRoofIndexRef.current = 0;
        setActiveRoofIndex(0);
        undoStackRef.current = [];
        redoStackRef.current = [];
        setHistoryVersion((value) => value + 1);
        dispatch({
          type: "LOAD_LAYOUT",
          roof,
          metrics: roof ? calculateRoofMetrics(roof) : null,
          obstructions,
        });
        if (!layoutJson.ok && layoutJson.error) setLoadError(layoutJson.error);
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Design Studio could not load.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    if (tiltManual) return;
    setPanelTiltDeg(recommendedTiltFromLatitude(center[1]));
  }, [center, tiltManual]);

  const removeRoofListeners = useCallback(() => {
    roofListenersRef.current.forEach((listener) => listener.remove());
    roofListenersRef.current = [];
  }, []);

  const clearDraftOverlay = useCallback(() => {
    draftPolygonRef.current?.setMap(null);
    draftPolygonRef.current = null;
    draftLineRef.current?.setMap(null);
    draftLineRef.current = null;
    draftMarkersRef.current.forEach((marker) => marker.setMap(null));
    draftMarkersRef.current = [];
  }, []);

  const clearRoofEditMarkers = useCallback(() => {
    roofEditMarkersRef.current.forEach((marker) => marker.setMap(null));
    roofEditMarkersRef.current = [];
  }, []);

  /** Compact draggable corners (native Polygon editable handles are oversized). */
  const refreshRoofEditMarkers = useCallback(() => {
    clearRoofEditMarkers();
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;
    if (roofLockedRef.current) return;

    const sectionIndex = activeRoofIndexRef.current;
    const polygon = roofPolygonsRef.current[sectionIndex];
    if (!polygon) return;

    const path = polygon.getPath();
    for (let i = 0; i < path.getLength(); i++) {
      const vertexIndex = i;
      const marker = new google.maps.Marker({
        map,
        position: path.getAt(i),
        draggable: true,
        zIndex: PANEL_Z_INDEX + 2,
        cursor: "grab",
        title: "Drag corner · right-click to remove",
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 2.5,
          fillColor: "#ffffff",
          fillOpacity: 0.9,
          strokeColor: "#0f766e",
          strokeOpacity: 0.95,
          strokeWeight: 1.5,
        },
      });
      marker.addListener("drag", () => {
        const pos = marker.getPosition();
        if (pos) path.setAt(vertexIndex, pos);
      });
      marker.addListener("dragend", () => {
        window.setTimeout(() => refreshRoofEditMarkersRef.current(), 0);
      });
      const removeCorner = () => {
        if (path.getLength() <= 3) return;
        path.removeAt(vertexIndex);
        window.setTimeout(() => refreshRoofEditMarkersRef.current(), 0);
      };
      marker.addListener("rightclick", removeCorner);
      marker.addListener("contextmenu", removeCorner);
      roofEditMarkersRef.current.push(marker);
    }
  }, [clearRoofEditMarkers]);

  refreshRoofEditMarkersRef.current = refreshRoofEditMarkers;

  const renderDraftOverlay = useCallback(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;
    const points = drawingPointsRef.current;
    if (points.length === 0) {
      clearDraftOverlay();
      return;
    }

    if (draftPolygonRef.current) {
      draftPolygonRef.current.setPath(points);
    } else {
      draftPolygonRef.current = new google.maps.Polygon({
        map,
        paths: points,
        clickable: false,
        strokeOpacity: 0,
        fillColor: "#f97316",
        fillOpacity: 0.18,
        zIndex: 2,
      });
    }

    const dashSymbol: google.maps.Symbol = {
      path: "M 0,-1 0,1",
      strokeOpacity: 0.75,
      strokeColor: "#f43f5e",
      strokeWeight: 1.25,
      scale: 2.2,
    };
    const linePath = points.length >= 3 ? [...points, points[0]] : points;
    if (draftLineRef.current) {
      draftLineRef.current.setPath(linePath);
      draftLineRef.current.setOptions({
        icons: [{ icon: dashSymbol, offset: "0", repeat: "8px" }],
      });
    } else {
      draftLineRef.current = new google.maps.Polyline({
        map,
        path: linePath,
        clickable: false,
        strokeOpacity: 0,
        icons: [{ icon: dashSymbol, offset: "0", repeat: "8px" }],
        zIndex: 3,
      });
    }

    draftMarkersRef.current.forEach((marker) => marker.setMap(null));
    draftMarkersRef.current = points.map((point, index) => {
      const marker = new google.maps.Marker({
        map,
        position: point,
        zIndex: 4,
        title:
          index === 0 && points.length >= 3
            ? "Click here to close the roof · right-click to remove"
            : "Right-click to remove this corner",
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: index === 0 ? 2.6 : 2,
          fillColor: index === 0 ? "#f43f5e" : "#ffffff",
          fillOpacity: index === 0 ? 0.85 : 0.75,
          strokeColor: "#f43f5e",
          strokeOpacity: 0.9,
          strokeWeight: 1.25,
        },
      });
      marker.addListener("click", () => {
        // Clicking the first corner closes the polygon; other corners just forward the click.
        if (index === 0 && drawingPointsRef.current.length >= 3) {
          finishDrawingRef.current?.();
        }
      });
      marker.addListener("contextmenu", () => {
        draftCornerDeleteRef.current?.(index);
      });
      return marker;
    });
  }, [clearDraftOverlay]);

  const commitRoof = useCallback((roof: RoofGeometry | null, recordHistory = true) => {
    const previous = currentRoofRef.current;
    if (JSON.stringify(previous) === JSON.stringify(roof)) return;

    if (recordHistory && !applyingHistoryRef.current) {
      undoStackRef.current.push(previous ? structuredClone(previous) : null);
      if (undoStackRef.current.length > 50) undoStackRef.current.shift();
      redoStackRef.current = [];
    }

    currentRoofRef.current = roof ? structuredClone(roof) : null;
    if (roof) {
      dispatch({ type: "COMMIT_POLYGON", roof, metrics: calculateRoofMetrics(roof) });
    } else {
      dispatch({ type: "DELETE_POLYGON" });
    }
    setHistoryVersion((value) => value + 1);
  }, []);

  const selectRoofSection = useCallback((index: number) => {
    const polygons = roofPolygonsRef.current;
    if (index < 0 || index >= polygons.length) return;
    activeRoofIndexRef.current = index;
    setActiveRoofIndex(index);
    roofPolygonRef.current = polygons[index];
    polygons.forEach((polygon, polygonIndex) => {
      const selected = polygonIndex === index;
      const locked = roofLockedRef.current;
      polygon.setOptions({
        clickable: !locked,
        // Native editable handles are oversized — use custom corner markers.
        editable: false,
        strokeColor: selected ? "#0f766e" : "#0369a1",
        strokeWeight: selected ? 2.5 : 2,
        fillColor: selected ? "#14b8a6" : "#38bdf8",
        fillOpacity: selected ? 0.18 : 0.1,
        zIndex: ROOF_Z_INDEX,
      });
    });
    refreshRoofEditMarkers();
  }, [refreshRoofEditMarkers]);

  const syncRoofPolygon = useCallback(
    (polygon: google.maps.Polygon, sectionIndex: number) => {
      const points = polygon
        .getPath()
        .getArray()
        .map((point) => [point.lng(), point.lat()]);
      if (points.length < 3) return;
      points.push([...points[0]]);
      const section = normalizeRoofPolygon({ type: "Polygon", coordinates: [points] });
      if (!section || !currentRoofRef.current) return;
      const sections = roofGeometryToPolygons(currentRoofRef.current);
      if (!sections[sectionIndex]) return;
      sections[sectionIndex] = section;
      commitRoof(polygonsToRoofGeometry(sections));
    },
    [commitRoof]
  );

  const attachRoofListeners = useCallback(
    (polygon: google.maps.Polygon, sectionIndex: number) => {
      const path = polygon.getPath();
      roofListenersRef.current.push(
        google.maps.event.addListener(path, "set_at", () => syncRoofPolygon(polygon, sectionIndex)),
        google.maps.event.addListener(path, "insert_at", () => syncRoofPolygon(polygon, sectionIndex)),
        google.maps.event.addListener(path, "remove_at", () => syncRoofPolygon(polygon, sectionIndex)),
        google.maps.event.addListener(polygon, "click", (event: google.maps.PolyMouseEvent) => {
          selectRoofSection(sectionIndex);
          if (event.latLng) studioClickRef.current?.(event.latLng);
        }),
        google.maps.event.addListener(polygon, "contextmenu", (event: google.maps.PolyMouseEvent) => {
          selectRoofSection(sectionIndex);
          if (event.vertex == null) return;
          const path = polygon.getPath();
          if (path.getLength() <= 3) return;
          path.removeAt(event.vertex);
        })
      );
    },
    [selectRoofSection, syncRoofPolygon]
  );

  const renderRoofGeometry = useCallback(
    (roof: RoofGeometry | null) => {
      const map = mapRef.current;
      if (!map || !window.google?.maps) return;
      removeRoofListeners();
      clearRoofEditMarkers();
      roofPolygonsRef.current.forEach((polygon) => polygon.setMap(null));
      roofPolygonsRef.current = [];
      roofPolygonRef.current = null;
      if (!roof) return;

      const sections = roofGeometryToPolygons(roof);
      const selectedIndex = Math.min(activeRoofIndexRef.current, sections.length - 1);
      activeRoofIndexRef.current = selectedIndex;
      setActiveRoofIndex(selectedIndex);
      roofPolygonsRef.current = sections.map((section, index) => {
        const selected = index === selectedIndex;
        const path = section.coordinates[0]
          .slice(0, -1)
          .map(([lng, lat]) => ({ lat, lng }));
        const locked = roofLockedRef.current;
        const polygon = new google.maps.Polygon({
          map,
          paths: path,
          clickable: !locked,
          editable: false,
          draggable: false,
          strokeColor: selected ? "#0f766e" : "#0369a1",
          strokeOpacity: 1,
          strokeWeight: selected ? 2.5 : 2,
          fillColor: selected ? "#14b8a6" : "#38bdf8",
          fillOpacity: selected ? 0.18 : 0.1,
          zIndex: ROOF_Z_INDEX,
        });
        attachRoofListeners(polygon, index);
        return polygon;
      });
      roofPolygonRef.current = roofPolygonsRef.current[selectedIndex] ?? null;
      refreshRoofEditMarkers();
    },
    [attachRoofListeners, clearRoofEditMarkers, refreshRoofEditMarkers, removeRoofListeners]
  );

  useEffect(() => {
    if (!mapContainerEl || !googleMapsKey || mapRef.current) return;

    let cancelled = false;
    void loadGoogleMaps(googleMapsKey)
      .then((maps) => {
        if (cancelled) return;
        const initialCenter = {
          lat: initialCenterRef.current[1],
          lng: initialCenterRef.current[0],
        };
        const map = new maps.Map(mapContainerEl, {
          center: initialCenter,
          zoom: initialCenterRef.current[0] === DEFAULT_CENTER[0] ? 5 : 21,
          mapTypeId: maps.MapTypeId.HYBRID,
          tilt: 0,
          heading: 0,
          minZoom: 3,
          maxZoom: MAP_MAX_ZOOM,
          isFractionalZoomEnabled: true,
          streetViewControl: false,
          fullscreenControl: true,
          zoomControl: true,
          scaleControl: true,
          rotateControl: true,
          rotateControlOptions: {
            position: maps.ControlPosition.RIGHT_TOP,
          },
          mapTypeControl: true,
          mapTypeControlOptions: {
            style: maps.MapTypeControlStyle.DROPDOWN_MENU,
            position: maps.ControlPosition.TOP_CENTER,
            mapTypeIds: [
              maps.MapTypeId.ROADMAP,
              maps.MapTypeId.HYBRID,
              maps.MapTypeId.SATELLITE,
              maps.MapTypeId.TERRAIN,
            ],
          },
          gestureHandling: "greedy",
          scrollwheel: true,
          clickableIcons: false,
        });
        mapRef.current = map;
        // Keep API max high even when satellite imagery tiles stop earlier (pixelated but usable).
        map.setOptions({ maxZoom: MAP_MAX_ZOOM, minZoom: 3, isFractionalZoomEnabled: true });
        map.addListener("maptypeid_changed", () => {
          map.setOptions({ maxZoom: MAP_MAX_ZOOM, minZoom: 3, isFractionalZoomEnabled: true });
        });

        studioClickRef.current = (latLng: google.maps.LatLng) => {
          if (mobileViewOnlyRef.current) {
            // View-only: empty map clears selection; no place / draw.
            if (selectedPanelIdsRef.current.length > 0) {
              setSelectedPanelIds([]);
            }
            return;
          }
          const type = addObstructionRef.current;
          if (type) {
            dispatch({
              type: "PLACE_OBSTRUCTION",
              obstruction: newObstruction(type, latLng.lng(), latLng.lat()),
            });
            addObstructionRef.current = null;
            setPendingObstruction(null);
            return;
          }
          if (placingLabelRef.current) {
            if (featureShapeRef.current !== "point") {
              setFeatureVertices((points) => points.length < 200 ? [...points, [latLng.lng(), latLng.lat()]] : points);
              return;
            }
            const text = (labelDraftTextRef.current || "Label").trim().slice(0, 40);
            const id = crypto.randomUUID();
            setMapLabels((prev) => prev.length >= 500 ? prev : [
              ...prev,
              { id, lng: latLng.lng(), lat: latLng.lat(), text: text || "Label" },
            ]);
            setPanelDirty(true);
            setPlacingLabel(false);
            placingLabelRef.current = false;
            mapRef.current?.setOptions({ draggableCursor: null });
            return;
          }
          if (studioToolRef.current === "place_panel") {
            placePanelRef.current?.(latLng);
            return;
          }
          const isDrawing = map.get("sol52DrawingRoof") === true;
          if (!isDrawing) {
            // Select / Move: click empty map (outside panels) clears selection.
            const tool = studioToolRef.current;
            if (
              (tool === "select" || tool === "move_group" || tool == null) &&
              selectedPanelIdsRef.current.length > 0
            ) {
              setSelectedPanelIds([]);
            }
            return;
          }
          const points = drawingPointsRef.current;
          if (points.length >= 3) {
            const first = points[0];
            const zoom = map.getZoom() ?? 20;
            const metersPerPixel =
              (156543.03392 * Math.cos((first.lat * Math.PI) / 180)) / 2 ** zoom;
            const dx =
              (latLng.lng() - first.lng) * 111_320 * Math.cos((first.lat * Math.PI) / 180);
            const dy = (latLng.lat() - first.lat) * 110_540;
            if (Math.hypot(dx, dy) <= metersPerPixel * SNAP_CLOSE_PX / Math.max(1, mapExtraScaleRef.current)) {
              finishDrawingRef.current?.();
              return;
            }
          }
          drawingPointsRef.current = [
            ...drawingPointsRef.current,
            { lat: latLng.lat(), lng: latLng.lng() },
          ];
          drawingRedoRef.current = [];
          setDrawingPointCount(drawingPointsRef.current.length);
          const closedPoints = drawingPointsRef.current.map((point) => [point.lng, point.lat]);
          if (closedPoints.length >= 3) {
            closedPoints.push([...closedPoints[0]]);
            const draftRoof = normalizeRoofPolygon({
              type: "Polygon",
              coordinates: [closedPoints],
            });
            setDrawingMetrics(draftRoof ? calculateRoofMetrics(draftRoof) : null);
          } else {
            setDrawingMetrics(null);
          }
          renderDraftOverlay();
        };

        if (initialRoofRef.current) {
          const sections = roofGeometryToPolygons(initialRoofRef.current);
          renderRoofGeometry(initialRoofRef.current);
          const bounds = new maps.LatLngBounds();
          sections.forEach((section) => {
            section.coordinates[0]
              .slice(0, -1)
              .forEach(([lng, lat]) => bounds.extend({ lat, lng }));
          });
          map.fitBounds(bounds, 70);
        }

        mapListenersRef.current.push(
          map.addListener("click", (event: google.maps.MapMouseEvent) => {
            if (event.latLng) studioClickRef.current?.(event.latLng);
          }),
          map.addListener("dblclick", () => {
            if (map.get("sol52DrawingRoof") === true && drawingPointsRef.current.length >= 3) {
              finishDrawingRef.current?.();
            }
          }),
          map.addListener("contextmenu", () => {
            if (map.get("sol52DrawingRoof") === true && drawingPointsRef.current.length >= 3) {
              finishDrawingRef.current?.();
            }
          }),
          map.addListener("idle", () => {
            const next = map.getCenter();
            if (next) {
              const lng = next.lng();
              const lat = next.lat();
              setCenter((prev) =>
                Math.abs(prev[0] - lng) < 1e-7 && Math.abs(prev[1] - lat) < 1e-7
                  ? prev
                  : [lng, lat]
              );
            }
            const heading = map.getHeading();
            if (typeof heading === "number") setMapHeading(heading);
            const typeId = map.getMapTypeId();
            if (typeId === "roadmap" || typeId === "hybrid" || typeId === "satellite") {
              setMapTypeId(typeId);
            }
          })
        );

        // OverlayView needs a real pane node or getProjection() stays null.
        const projectionOverlay = new maps.OverlayView();
        let projectionHost: HTMLDivElement | null = null;
        projectionOverlay.onAdd = function onAdd() {
          projectionHost = document.createElement("div");
          projectionHost.style.cssText = "position:absolute;width:0;height:0;left:0;top:0;";
          this.getPanes()?.overlayMouseTarget.appendChild(projectionHost);
        };
        projectionOverlay.draw = () => {};
        projectionOverlay.onRemove = () => {
          projectionHost?.remove();
          projectionHost = null;
        };
        projectionOverlay.setMap(map);
        projectionOverlayRef.current = projectionOverlay;

        setMapReady(true);
        setLoadError("");
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Google Maps failed to load. Check API key, billing, and enabled APIs."
          );
        }
      });

    return () => {
      cancelled = true;
      if (projectionOverlayRef.current) {
        projectionOverlayRef.current.setMap(null);
        projectionOverlayRef.current = null;
      }
      mapListenersRef.current.forEach((listener) => listener.remove());
      mapListenersRef.current = [];
      removeRoofListeners();
      markersRef.current.forEach((marker) => marker.setMap(null));
      markersRef.current = [];
      gpsMarkerRef.current?.setMap(null);
      gpsMarkerRef.current = null;
      circlesRef.current.forEach((circle) => circle.setMap(null));
      circlesRef.current = [];
      panelListenersRef.current.forEach((listener) => listener.remove());
      panelListenersRef.current = [];
      panelPolygonsRef.current.forEach((polygon) => polygon.setMap(null));
      panelPolygonsRef.current = [];
      panelCellLinesRef.current.forEach((line) => line.setMap(null));
      panelCellLinesRef.current = [];
      shadowPolygonsRef.current.forEach((polygon) => polygon.setMap(null));
      shadowPolygonsRef.current = [];
      roofPolygonsRef.current.forEach((polygon) => polygon.setMap(null));
      roofPolygonsRef.current = [];
      roofPolygonRef.current = null;
      clearDraftOverlay();
      studioClickRef.current = null;
      mapRef.current = null;
      setMapReady(false);
    };
  }, [googleMapsKey, mapContainerEl, removeRoofListeners, renderRoofGeometry, renderDraftOverlay, clearDraftOverlay]);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !window.google?.maps) return;
    const map = mapRef.current;

    const redrawObstructions = () => {
      markersRef.current.forEach((marker) => marker.setMap(null));
      circlesRef.current.forEach((circle) => circle.setMap(null));
      circlesRef.current = [];
      markersRef.current = [];
      if (!showObstructionOverlaysRef.current) return;
      const zoom = map.getZoom() ?? 20;

      markersRef.current = state.obstructions.map((obstruction) => {
        const radiusFt = effectiveObstructionRadiusFt(obstruction);
        const style = OBSTRUCTION_MAP_STYLE[obstruction.type];
        const isSelected = obstruction.id === state.selectedObstructionId;
        // Visual body: stored radius (tank size). Keep-out ring uses effective radius.
        const bodyRadiusFt = Math.max(
          0.5,
          Math.min(radiusFt, obstruction.radius_ft && obstruction.radius_ft > 0 ? obstruction.radius_ft : radiusFt)
        );

        if (radiusFt > 0) {
          // Faint keep-out (packing clearance) — dashed feel via low opacity.
          circlesRef.current.push(
            new google.maps.Circle({
              map,
              center: { lat: obstruction.lat, lng: obstruction.lng },
              radius: radiusFt * FT_TO_M,
              clickable: false,
              strokeColor: style.keepOutStroke,
              strokeOpacity: isSelected ? 0.75 : 0.45,
              strokeWeight: 1,
              fillColor: style.keepOutFill,
              fillOpacity: obstruction.type === "water_tank" ? 0.08 : 0.12,
              zIndex: 5,
            })
          );
        }

        // Solid body disk at true size (yellow tank, etc.).
        circlesRef.current.push(
          new google.maps.Circle({
            map,
            center: { lat: obstruction.lat, lng: obstruction.lng },
            radius: bodyRadiusFt * FT_TO_M,
            clickable: false,
            strokeColor: isSelected ? style.stroke : style.stroke,
            strokeOpacity: 0.95,
            strokeWeight: isSelected ? 2 : 1.25,
            fillColor: style.fill,
            fillOpacity: obstruction.type === "water_tank" ? 0.88 : 0.72,
            zIndex: 6,
          })
        );

        // Inner lid ring for water tank (top-down cylinder look).
        if (obstruction.type === "water_tank" && bodyRadiusFt > 0.75) {
          circlesRef.current.push(
            new google.maps.Circle({
              map,
              center: { lat: obstruction.lat, lng: obstruction.lng },
              radius: bodyRadiusFt * FT_TO_M * 0.55,
              clickable: false,
              strokeColor: "#a16207",
              strokeOpacity: 0.7,
              strokeWeight: 1,
              fillColor: "#fef08a",
              fillOpacity: 0.35,
              zIndex: 7,
            })
          );
        }

        const markerScale = obstructionMarkerScalePx(bodyRadiusFt, obstruction.lat, zoom);
        const showLabel = markerScale >= 8;
        const marker = new google.maps.Marker({
          map,
          position: { lat: obstruction.lat, lng: obstruction.lng },
          title: `${OBSTRUCTION_LABELS[obstruction.type]} · ⌀≈${(bodyRadiusFt * 2).toFixed(1)} ft · ${obstruction.height_ft} ft high${mobileViewOnlyRef.current ? "" : " · drag"}`,
          draggable: !mobileViewOnlyRef.current,
          cursor: "move",
          zIndex: isSelected ? 30 : 12,
          label: showLabel
            ? {
                text:
                  obstruction.type === "tree"
                    ? "TR"
                    : obstruction.type === "water_tank"
                      ? "WT"
                      : "OB",
                color: style.label,
                fontSize: markerScale >= 12 ? "9px" : "7px",
                fontWeight: "700",
              }
            : undefined,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            fillColor: isSelected ? style.stroke : style.fill,
            fillOpacity: obstruction.type === "water_tank" ? 0.15 : 0.95,
            strokeColor: isSelected ? "#fef08a" : "#ffffff",
            strokeWeight: isSelected ? 2 : 1,
            // Tiny handle when body circle already shows size; still zoom-aware.
            scale:
              obstruction.type === "water_tank"
                ? Math.max(3, Math.min(7, markerScale * 0.35))
                : markerScale,
          },
        });
        marker.addListener("click", () => {
          dispatch({ type: "SELECT_OBSTRUCTION", id: obstruction.id });
        });
        marker.addListener("dragstart", () => {
          dispatch({ type: "SELECT_OBSTRUCTION", id: obstruction.id });
        });
        marker.addListener("dragend", (event: google.maps.MapMouseEvent) => {
          if (mobileViewOnlyRef.current) return;
          if (!event.latLng) return;
          dispatch({
            type: "UPDATE_OBSTRUCTION",
            obstruction: { ...obstruction, lat: event.latLng.lat(), lng: event.latLng.lng() },
          });
        });
        return marker;
      });
    };

    redrawObstructions();
    const zoomListener = map.addListener("zoom_changed", redrawObstructions);
    return () => {
      google.maps.event.removeListener(zoomListener);
      markersRef.current.forEach((marker) => marker.setMap(null));
      markersRef.current = [];
      circlesRef.current.forEach((circle) => circle.setMap(null));
      circlesRef.current = [];
    };
  }, [mapReady, showObstructionOverlays, state.obstructions, state.selectedObstructionId]);

  useEffect(() => {
    placedPanelsRef.current = placedPanels;
  }, [placedPanels]);

  useEffect(() => {
    selectedPanelIdsRef.current = selectedPanelIds;
  }, [selectedPanelIds]);

  useEffect(() => {
    snapEnabledRef.current = snapEnabled;
  }, [snapEnabled]);

  useEffect(() => {
    panelSpecRef.current = panelSpec;
  }, [panelSpec]);

  useEffect(() => {
    panelOrientationRef.current = panelOrientation;
  }, [panelOrientation]);

  useEffect(() => {
    placingLabelRef.current = placingLabel;
  }, [placingLabel]);
  useEffect(() => {
    labelDraftTextRef.current = labelDraftText;
  }, [labelDraftText]);
  useEffect(() => {
    showPanelOverlaysRef.current = showPanelOverlays;
  }, [showPanelOverlays]);
  useEffect(() => {
    showObstructionOverlaysRef.current = showObstructionOverlays;
  }, [showObstructionOverlays]);
  useEffect(() => {
    showShadowOverlaysRef.current = showShadowOverlays;
  }, [showShadowOverlays]);
  useEffect(() => {
    mapLabelsRef.current = mapLabels;
  }, [mapLabels]);

  useEffect(() => {
    studioToolRef.current = studioTool;
  }, [studioTool]);

  const pushPanelHistory = useCallback((snapshot: PlacedPanel[]) => {
    panelUndoStackRef.current.push(structuredClone(snapshot));
    if (panelUndoStackRef.current.length > PANEL_HISTORY_LIMIT) {
      panelUndoStackRef.current.shift();
    }
    panelRedoStackRef.current = [];
    setHistoryVersion((value) => value + 1);
  }, []);

  const applyPanelSnapshot = useCallback(
    (panels: PlacedPanel[]) => {
      setPlacedPanels(panels);
      setSelectedPanelIds([]);
      setPanelDirty(true);
      if (state.roof) {
        setPanelMetrics(computePanelCoverageMetrics(state.roof, panels));
      } else {
        setPanelMetrics({ remainingAreaSqft: 0, coveragePct: 0 });
      }
    },
    [state.roof]
  );

  const undoPanels = useCallback(() => {
    const previous = panelUndoStackRef.current.pop();
    if (previous === undefined) return;
    panelRedoStackRef.current.push(structuredClone(placedPanelsRef.current));
    applyPanelSnapshot(previous);
    setHistoryVersion((value) => value + 1);
  }, [applyPanelSnapshot]);

  const redoPanels = useCallback(() => {
    const next = panelRedoStackRef.current.pop();
    if (next === undefined) return;
    panelUndoStackRef.current.push(structuredClone(placedPanelsRef.current));
    applyPanelSnapshot(next);
    setHistoryVersion((value) => value + 1);
  }, [applyPanelSnapshot]);

  const activeShadowPreset = SHADOW_SOLSTICE_PRESETS.find((item) => item.id === shadowPresetId);
  const shadowDate = useMemo(() => {
    if (customShadowDay && customShadowTime) {
      const date = new Date(customShadowDay + "T" + customShadowTime + ":00+05:30");
      return Number.isFinite(date.getTime()) ? date : null;
    }
    if (!activeShadowPreset) return null;
    return dateAtIst(new Date().getFullYear(), activeShadowPreset.month, activeShadowPreset.day,
      shadowHourFine ?? activeShadowPreset.hourIst);
  }, [activeShadowPreset, customShadowDay, customShadowTime, shadowHourFine]);
  const shadowPanels = useMemo(() => shadowScope === "section"
    ? placedPanels.filter((panel) => panel.section_index === activeRoofIndex) : placedPanels,
  [activeRoofIndex, placedPanels, shadowScope]);
  const shadowAnalysis = useMemo(() => shadowEnabled && shadowDate ? analyzePanelShadows({
    panels: shadowPanels,
    obstructions: state.obstructions,
    date: shadowDate,
    latitudeDeg: center[1],
    longitudeDeg: center[0],
    plantRoofHeightAglFt: plantRoofHeightFt,
  }) : null, [center, shadowPanels, plantRoofHeightFt, shadowDate, shadowEnabled, state.obstructions]);
  const shadowSampleLabel = shadowDate?.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
  });

  // Keep the shading map up to date for panel redraws.
  {
    const next = new Map<string, number>();
    for (const row of shadowAnalysis?.panelShades ?? []) {
      next.set(row.panelId, row.shadeFraction);
    }
    shadeByPanelIdRef.current = next;
  }

  useEffect(() => {
    if (!mapReady || !mapRef.current || !window.google?.maps) return;
    if (draggingPanelIdRef.current) return;
    panelListenersRef.current.forEach((listener) => listener.remove());
    panelListenersRef.current = [];
    panelPolygonsRef.current.forEach((polygon) => polygon.setMap(null));
    panelCellLinesRef.current.forEach((line) => line.setMap(null));
    panelCellLinesRef.current = [];
    if (!showPanelOverlays) {
      panelPolygonsRef.current = [];
      return;
    }
    const selectedSet = new Set(selectedPanelIds);
    // Cell separators are decorative. Thousands of Google Maps Polyline
    // instances make selection/drag noticeably laggy on large commercial roofs.
    const showPanelCellDetails = placedPanels.length <= 400;
    panelPolygonsRef.current = placedPanels.map((panel, panelIndex) => {
      const selected = selectedSet.has(panel.id);
      const path = panel.footprint_geojson.coordinates[0]
        .slice(0, -1)
        .map(([lng, lat]) => ({ lat, lng }));
      const toolNow = studioToolRef.current;
      const opticalActive = mapExtraScaleRef.current > 1;
      const placingObstruction = Boolean(pendingObstruction);
      const canDrag =
        !mobileViewOnlyRef.current &&
        !opticalActive &&
        !placingObstruction &&
        selected &&
        !panel.is_locked &&
        toolNow !== "place_panel" &&
        (toolNow === "select" || toolNow === "move_group" || toolNow == null);

      // Realistic PV look; Phase 4 shade tint when shadow overlay is on.
      const shadeFrac = shadeByPanelIdRef.current.get(panel.id) ?? 0;
      const fillColor =
        shadowEnabled && shadeFrac > 0.02
          ? shadeFillColor(shadeFrac, selected, panel.is_locked)
          : selected
            ? "#1e3a8a"
            : panel.is_locked
              ? "#1c1917"
              : "#0b1220";
      const strokeColor = selected ? "#93c5fd" : panel.is_locked ? "#fbbf24" : "#cbd5e1";
      const polygon = new google.maps.Polygon({
        map: mapRef.current!,
        paths: path,
        // Magnify overlay owns hits; while placing tanks/trees let clicks reach the map.
        clickable: !opticalActive && !placingObstruction,
        editable: false,
        draggable: canDrag,
        strokeColor,
        strokeOpacity: 0.95,
        strokeWeight: selected ? 2 : 1.25,
        fillColor,
        fillOpacity: selected ? 0.82 : 0.78,
        zIndex: selected ? PANEL_Z_INDEX_SELECTED : PANEL_Z_INDEX,
      });

      if (showPanelCellDetails) {
        for (const linePath of panelCellLinePaths(path)) {
          panelCellLinesRef.current.push(
            new google.maps.Polyline({
              map: mapRef.current!,
              path: linePath,
              clickable: false,
              strokeColor: selected ? "#60a5fa" : "#334155",
              strokeOpacity: selected ? 0.55 : 0.4,
              strokeWeight: 0.7,
              zIndex: selected ? PANEL_Z_INDEX_SELECTED + 1 : PANEL_Z_INDEX + 1,
            })
          );
        }
      }

      const pathFromFootprint = (footprint: PlacedPanel["footprint_geojson"]) =>
        footprint.coordinates[0].slice(0, -1).map(([lng, lat]) => ({ lat, lng }));

      panelListenersRef.current.push(
        google.maps.event.addListener(polygon, "click", (event: google.maps.MapMouseEvent) => {
          // Obstruction tool armed → place at click (do not steal for panel select).
          if (addObstructionRef.current) {
            if (event.latLng) studioClickRef.current?.(event.latLng);
            event.stop?.();
            event.domEvent?.stopPropagation?.();
            return;
          }
          const shift = !!(event.domEvent as MouseEvent | undefined)?.shiftKey;
          const tool = studioToolRef.current;
          // Select / Move: click panel → select it. Shift+click toggles multi-select.
          if (shift) {
            setSelectedPanelIds((current) =>
              current.includes(panel.id)
                ? current.filter((id) => id !== panel.id)
                : [...current, panel.id]
            );
          } else {
            setSelectedPanelIds([panel.id]);
          }
          if (tool === "place_panel") {
            setStudioTool(null);
            studioToolRef.current = null;
          }
          // Keep map click from clearing this selection.
          event.stop?.();
          event.domEvent?.stopPropagation?.();
          event.domEvent?.preventDefault?.();
        }),
        google.maps.event.addListener(polygon, "dragstart", () => {
          if (mobileViewOnlyRef.current) return;
          // Cell lines stay put while the polygon drags — clear until dragend rebuild.
          panelCellLinesRef.current.forEach((line) => line.setMap(null));
          panelCellLinesRef.current = [];
          draggingPanelIdRef.current = panel.id;
          const ids =
            selectedPanelIdsRef.current.includes(panel.id) && selectedPanelIdsRef.current.length > 0
              ? selectedPanelIdsRef.current
              : [panel.id];
          if (!selectedPanelIdsRef.current.includes(panel.id)) {
            setSelectedPanelIds(ids);
          }
          const footprints: Record<string, PlacedPanel["footprint_geojson"]> = {};
          for (const item of placedPanelsRef.current) {
            if (ids.includes(item.id)) {
              footprints[item.id] = structuredClone(item.footprint_geojson);
            }
          }
          const startCentroid = footprintCentroid(panel.footprint_geojson);
          if (!startCentroid) {
            draggingPanelIdRef.current = null;
            return;
          }
          groupDragStartRef.current = {
            primaryId: panel.id,
            startCentroid,
            footprints,
          };
        }),
        google.maps.event.addListener(polygon, "drag", () => {
          const drag = groupDragStartRef.current;
          if (!drag || drag.primaryId !== panel.id) return;
          const ringPath = polygon.getPath();
          if (ringPath.getLength() < 3) return;
          let sumLng = 0;
          let sumLat = 0;
          for (let i = 0; i < ringPath.getLength(); i += 1) {
            const pt = ringPath.getAt(i);
            sumLng += pt.lng();
            sumLat += pt.lat();
          }
          const n = ringPath.getLength();
          const dLng = sumLng / n - drag.startCentroid.lng;
          const dLat = sumLat / n - drag.startCentroid.lat;
          placedPanelsRef.current.forEach((item, index) => {
            if (item.id === panel.id) return;
            if (!drag.footprints[item.id]) return;
            const poly = panelPolygonsRef.current[index];
            if (!poly) return;
            const translated = translateFootprint(drag.footprints[item.id]!, dLng, dLat);
            poly.setPaths(pathFromFootprint(translated));
          });
        }),
        google.maps.event.addListener(polygon, "dragend", () => {
          const drag = groupDragStartRef.current;
          const ringPath = polygon.getPath();
          const ring: number[][] = [];
          for (let i = 0; i < ringPath.getLength(); i += 1) {
            const point = ringPath.getAt(i);
            ring.push([point.lng(), point.lat()]);
          }
          if (ring.length >= 3 && drag) {
            ring.push([...ring[0]!]);
            const movedFootprint = { type: "Polygon" as const, coordinates: [ring] };
            const movingIds = Object.keys(drag.footprints);
            const primaryOriginal = placedPanelsRef.current.find((item) => item.id === panel.id);
            if (primaryOriginal) {
              let dLng: number;
              let dLat: number;
              if (snapEnabledRef.current) {
                const anchors = placedPanelsRef.current.filter(
                  (item) => !movingIds.includes(item.id)
                );
                const snapped = snapPanelMove({
                  moved: primaryOriginal,
                  movedFootprint,
                  anchors,
                  panelSpec: panelSpecRef.current,
                  orientation: panelOrientationRef.current,
                  panelGapMm: 20,
                });
                dLng = snapped.dLng;
                dLat = snapped.dLat;
              } else {
                const end = footprintCentroid(movedFootprint);
                dLng = end ? end.lng - drag.startCentroid.lng : 0;
                dLat = end ? end.lat - drag.startCentroid.lat : 0;
              }
              const before = placedPanelsRef.current;
              const moved = before.filter((panel) => movingIds.includes(panel.id) && !panel.is_locked).map((panel) => ({
                ...panel,
                footprint_geojson: translateFootprint(drag.footprints[panel.id] ?? panel.footprint_geojson, dLng, dLat),
                is_manually_placed: true,
              }));
              const movedIds = new Set(moved.map((panel) => panel.id));
              const placed = placementRef.current?.(moved, before.filter((panel) => !movedIds.has(panel.id)));
              if (placed) {
                pushPanelHistory(before);
                const updates = new Map(placed.map((panel) => [panel.id, panel]));
                setPlacedPanels(before.map((panel) => updates.get(panel.id) ?? panel));
                setPanelDirty(true);
              } else {
                setPlacedPanels([...before]);
              }
            }
          }
          groupDragStartRef.current = null;
          draggingPanelIdRef.current = null;
        })
      );
      return polygon;
    });
  }, [
    mapReady,
    mapExtraScale,
    pendingObstruction,
    placedPanels,
    pushPanelHistory,
    selectedPanelIds,
    shadowAnalysis,
    shadowEnabled,
    showPanelOverlays,
    studioTool,
  ]);

  // Phase 4 — draw roof-plane shadow footprints for the active sun sample.
  useEffect(() => {
    if (!mapReady || !mapRef.current || !window.google?.maps) return;
    shadowPolygonsRef.current.forEach((poly) => poly.setMap(null));
    shadowPolygonsRef.current = [];
    if (!showShadowOverlays) return;
    if (!shadowEnabled || !shadowAnalysis?.usableDaylight) return;

    const polys: google.maps.Polygon[] = [];
    for (const obstruction of state.obstructions) {
      const shadow = obstructionShadowPolygon(
        obstruction,
        shadowAnalysis.sun.altitudeDeg,
        shadowAnalysis.sun.shadowBearingDeg,
        plantRoofHeightFt
      );
      if (!shadow) continue;
      const path =
        shadow.mapPath ??
        (shadow.geometry.type === "Polygon"
          ? shadow.geometry.coordinates[0]
              .slice(0, -1)
              .map(([lng, lat]) => ({ lat, lng }))
          : null);
      if (!path || path.length < 3) continue;
      polys.push(
        new google.maps.Polygon({
          map: mapRef.current!,
          paths: path,
          clickable: false,
          strokeColor: "#334155",
          strokeOpacity: 0.55,
          strokeWeight: 1.25,
          fillColor: "#020617",
          fillOpacity: 0.48,
          // Above panels (6–8) so cast is obvious on satellite.
          zIndex: 50,
        })
      );
    }
    shadowPolygonsRef.current = polys;
    return () => {
      polys.forEach((poly) => poly.setMap(null));
    };
  }, [mapReady, plantRoofHeightFt, shadowAnalysis, shadowEnabled, showShadowOverlays, state.obstructions]);

  // Map annotation labels (Wave B)
  useEffect(() => {
    if (!mapReady || !mapRef.current || !window.google?.maps) return;
    labelMarkersRef.current.forEach((m) => m.setMap(null));
    labelMarkersRef.current = mapLabels.map((label) => {
      const marker = new google.maps.Marker({
        map: mapRef.current!,
        position: { lat: label.lat, lng: label.lng },
        label: {
          text: label.text.slice(0, 16),
          color: "#0f172a",
          fontSize: "11px",
          fontWeight: "700",
        },
        title: label.text,
        zIndex: 60,
      });
      return marker;
    });
    const overlays: Array<google.maps.Polygon | google.maps.Polyline | google.maps.Marker> = [];
    const toPath = (vertices: SiteCoordinate[]) => vertices.map(([lng, lat]) => ({ lat, lng }));
    for (const feature of mapLabels) {
      if (feature.kind === "area") {
        overlays.push(new google.maps.Polygon({ map: mapRef.current, paths: toPath(feature.vertices),
          fillColor: "#14b8a6", fillOpacity: 0.15, strokeColor: "#0f766e", strokeWeight: 2, clickable: false }));
      } else if (feature.kind === "line") {
        overlays.push(new google.maps.Polyline({ map: mapRef.current, path: toPath(feature.vertices),
          strokeColor: "#f59e0b", strokeWeight: 3, clickable: false }));
        for (const position of toPath(siteFeatureLights(feature))) {
          overlays.push(new google.maps.Marker({ map: mapRef.current, position, clickable: false,
            icon: { path: google.maps.SymbolPath.CIRCLE, fillColor: "#fbbf24", fillOpacity: 1, strokeColor: "#92400e", strokeWeight: 1, scale: 3 } }));
        }
      }
    }
    if (placingLabel && featureVertices.length) {
      overlays.push(new google.maps.Polyline({ map: mapRef.current, path: toPath(featureVertices),
        strokeWeight: 3, strokeColor: "#14b8a6", clickable: false }));
    }
    return () => {
      overlays.forEach((overlay) => overlay.setMap(null));
      labelMarkersRef.current.forEach((m) => m.setMap(null));
      labelMarkersRef.current = [];
    };
  }, [featureVertices, mapLabels, mapReady, placingLabel]);

  // Persist plant roof height even when layout isn't marked dirty yet.
  useEffect(() => {
    if (mobileViewOnlyRef.current) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        const existing = await readSiteLayoutDraft(projectId);
        if (!existing) {
          if (!state.roof && state.obstructions.length === 0 && placedPanels.length === 0) return;
          await writeSiteLayoutDraft(projectId, {
            roof: state.roof,
            obstructions: state.obstructions,
            center_lat: center[1],
            center_lng: center[0],
            roof_type: roofType || null,
            plant_roof_height_ft: plantRoofHeightFt,
            updated_at: new Date().toISOString(),
            panel_spec: panelSpec,
            panel_orientation: panelOrientation,
            panel_setback_ft: panelSetbackFt,
            panel_tilt_deg: panelTiltDeg,
            mounting_type: mountingType,
            panels: placedPanels,
            panel_remaining_area_sqft: panelMetrics.remainingAreaSqft,
            panel_coverage_pct: panelMetrics.coveragePct,
            safety_profile_id: safetyProfileId,
            panel_walkway_ft: panelWalkwayFt,
            obstruction_clearance_ft: obstructionClearanceFt,
            map_labels: mapLabelsRef.current,
          });
          return;
        }
        if (existing.plant_roof_height_ft === plantRoofHeightFt) return;
        await writeSiteLayoutDraft(projectId, {
          ...existing,
          plant_roof_height_ft: plantRoofHeightFt,
          updated_at: new Date().toISOString(),
        });
      })();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    center,
    mountingType,
    obstructionClearanceFt,
    panelMetrics.coveragePct,
    panelMetrics.remainingAreaSqft,
    panelOrientation,
    panelSetbackFt,
    panelSpec,
    panelTiltDeg,
    panelWalkwayFt,
    placedPanels,
    plantRoofHeightFt,
    projectId,
    roofType,
    safetyProfileId,
    state.obstructions,
    state.roof,
  ]);

  useEffect(() => {
    if (mobileViewOnlyRef.current) return;
    if (!state.dirty && !panelDirty) return;
    const timer = window.setTimeout(() => {
      void writeSiteLayoutDraft(projectId, {
        roof: state.roof,
        obstructions: state.obstructions,
        center_lat: center[1],
        center_lng: center[0],
        roof_type: roofType || null,
        plant_roof_height_ft: plantRoofHeightFt,
        updated_at: new Date().toISOString(),
        panel_spec: panelSpec,
        panel_orientation: panelOrientation,
        panel_setback_ft: panelSetbackFt,
        panel_tilt_deg: panelTiltDeg,
        mounting_type: mountingType,
        panels: placedPanels,
        panel_remaining_area_sqft: panelMetrics.remainingAreaSqft,
        panel_coverage_pct: panelMetrics.coveragePct,
        safety_profile_id: safetyProfileId,
        panel_walkway_ft: panelWalkwayFt,
        obstruction_clearance_ft: obstructionClearanceFt,
        map_labels: mapLabels,
        site_loads: siteLoads,
        inverter_catalog_id: inverterId,
        base_panel_layout_id: currentPanelLayout?.id ?? null,
        base_site_layout_id: currentLayout?.id ?? null,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    center,
    currentPanelLayout?.id,
    currentLayout?.id,
    inverterId,
    siteLoads,
    panelDirty,
    panelMetrics.coveragePct,
    panelMetrics.remainingAreaSqft,
    panelOrientation,
    panelSetbackFt,
    panelTiltDeg,
    panelWalkwayFt,
    obstructionClearanceFt,
    safetyProfileId,
    mountingType,
    panelSpec,
    placedPanels,
    plantRoofHeightFt,
    projectId,
    roofType,
    mapLabels,
    state.dirty,
    state.obstructions,
    state.roof,
  ]);

  const selectedObstruction = useMemo(
    () => state.obstructions.find((item) => item.id === state.selectedObstructionId) ?? null,
    [state.obstructions, state.selectedObstructionId]
  );

  // Keep obstruction field drafts in sync when selection / saved values change (not while typing).
  useEffect(() => {
    if (obsHeightFocusedRef.current || obsRadiusFocusedRef.current) return;
    if (!selectedObstruction) {
      setObsHeightText("");
      setObsRadiusText("");
      return;
    }
    setObsHeightText(String(selectedObstruction.height_ft ?? 0));
    const storedRadius = selectedObstruction.radius_ft;
    setObsRadiusText(
      String(
        storedRadius != null && storedRadius > 0
          ? storedRadius
          : effectiveObstructionRadiusFt(selectedObstruction)
      )
    );
  }, [
    selectedObstruction,
    selectedObstruction?.id,
    selectedObstruction?.height_ft,
    selectedObstruction?.radius_ft,
    selectedObstruction?.type,
  ]);

  const roofSections = useMemo(
    () => (state.roof ? roofGeometryToPolygons(state.roof) : []),
    [state.roof]
  );
  const selectedRoofMetrics = useMemo(() => {
    const section = roofSections[activeRoofIndex];
    return section ? calculateRoofMetrics(section) : null;
  }, [activeRoofIndex, roofSections]);
  const displayedMetrics = drawingRoof ? drawingMetrics : state.metrics;

  const azimuthAdvice = useMemo(() => {
    const az = selectedRoofMetrics?.azimuthDeg ?? displayedMetrics?.azimuthDeg ?? null;
    if (az == null) return null;
    return adviseRoofAzimuth(az);
  }, [displayedMetrics?.azimuthDeg, selectedRoofMetrics?.azimuthDeg]);

  /** Yaw from auto layout (0°) after west/east rotate nudges. */
  const panelRotationSummary = useMemo(() => {
    const source =
      selectedPanelIds.length > 0
        ? placedPanels.filter((panel) => selectedPanelIds.includes(panel.id))
        : placedPanels;
    if (source.length === 0) return null;
    const vals = source.map((panel) => Math.round(panel.rotation_deg * 10) / 10);
    const first = vals[0]!;
    const uniform = vals.every((value) => Math.abs(value - first) < 0.05);
    const scope = selectedPanelIds.length > 0 ? ("selection" as const) : ("plant" as const);
    if (!uniform) {
      return {
        scope,
        deg: null as number | null,
        label: "Mixed",
        detail: "Selected panels have different yaw — select a matching group to rotate together.",
      };
    }
    const deg = first;
    const abs = Math.abs(deg);
    const dir = deg === 0 ? "" : deg < 0 ? " west" : " east";
    const label =
      deg === 0
        ? "0°"
        : `${deg > 0 ? "+" : ""}${Number.isInteger(deg) ? String(deg) : deg.toFixed(1)}°`;
    return {
      scope,
      deg,
      label,
      detail:
        abs === 0
          ? "No yaw from auto layout"
          : `${abs}°${dir} from auto layout (toolbar rotate ±5°)`,
    };
  }, [placedPanels, selectedPanelIds]);

  const rowPitchM = useMemo(() => {
    const lengthM = moduleLengthForOrientationM(
      panelSpec.width_mm,
      panelSpec.height_mm,
      panelOrientation
    );
    return recommendedRowPitchM({
      tiltDeg: panelTiltDeg,
      moduleLengthM: lengthM,
      latitudeDeg: center[1],
      mounting: mountingType,
    });
  }, [center, mountingType, panelOrientation, panelSpec.height_mm, panelSpec.width_mm, panelTiltDeg]);

  const dcKwLive = placedPanels.length
    ? (placedPanels.length * panelSpec.wattage) / 1000
    : 0;

  const yieldEstimate = useMemo(() => {
    if (dcKwLive <= 0) return null;
    return estimateDesignAnnualYield({
      dcKw: dcKwLive,
      tiltDeg: panelTiltDeg,
      latitudeDeg: center[1],
      roofAzimuthDeg: selectedRoofMetrics?.azimuthDeg ?? displayedMetrics?.azimuthDeg ?? null,
    });
  }, [
    center,
    dcKwLive,
    displayedMetrics?.azimuthDeg,
    panelTiltDeg,
    selectedRoofMetrics?.azimuthDeg,
  ]);

  const designPackModel = useMemo(() => {
    if (!designPackOpen) return null;
    return buildDesignStudioPackModel({
      projectName: project?.official_name || project?.lead_name || "Project",
      projectId,
      center,
      roof: state.roof,
      roofAreaSqft: state.metrics?.areaSqft ?? null,
      roofAzimuthDeg: state.metrics?.azimuthDeg ?? null,
      roofType: roofType || null,
      obstructions: state.obstructions,
      panels: placedPanels,
      panelSpec,
      orientation: panelOrientation,
      tiltDeg: panelTiltDeg,
      mountingType,
      setbackFt: panelSetbackFt,
      coveragePct: panelMetrics.coveragePct,
      remainingAreaSqft: panelMetrics.remainingAreaSqft,
      plantRoofHeightFt,
      shadowAnalysis: shadowEnabled ? shadowAnalysis : null,
      shadowSampleLabel: shadowEnabled && shadowSampleLabel ? shadowSampleLabel + " IST" + (shadowScope === "section" ? " · Area " + (activeRoofIndex + 1) : "") : null,
      annualYieldKwh: yieldEstimate?.annualKwh ?? null,
    });
  }, [
    activeRoofIndex,
    shadowSampleLabel,
    shadowScope,
    center,
    designPackOpen,
    mountingType,
    panelMetrics.coveragePct,
    panelMetrics.remainingAreaSqft,
    panelOrientation,
    panelSetbackFt,
    panelSpec,
    panelTiltDeg,
    placedPanels,
    plantRoofHeightFt,
    project?.lead_name,
    project?.official_name,
    projectId,
    roofType,
    shadowAnalysis,
    shadowEnabled,
    state.metrics?.areaSqft,
    state.metrics?.azimuthDeg,
    state.obstructions,
    state.roof,
    yieldEstimate?.annualKwh,
  ]);

  const engineeringWarnings = useMemo(
    () =>
      evaluateEngineeringRules({
        roof: state.roof,
        obstructions: state.obstructions,
        panels: placedPanels,
        panelSpec,
        orientation: panelOrientation,
        setbackFt: panelSetbackFt,
        tiltDeg: panelTiltDeg,
        mountingType,
        latitudeDeg: center[1],
        maxDcCapacityKw: maxCapacity.maxDcCapacityKw,
        targetKw,
        packMode,
      }),
    [
      center,
      maxCapacity.maxDcCapacityKw,
      mountingType,
      packMode,
      panelOrientation,
      panelSetbackFt,
      panelSpec,
      panelTiltDeg,
      placedPanels,
      state.obstructions,
      state.roof,
      targetKw,
    ]
  );

  const mixedArray = panelOrientation === "east_west" || new Set(placedPanels.map((panel) => panel.section_index)).size > 1;
  const engineering = useMemo(() => {
    if (mixedArray) return null;
    if (!panelDirty && currentPanelLayout?.engineering_snapshot) return currentPanelLayout.engineering_snapshot;
    return calculateStudioEquipment(engineeringLibrary, panelSpec, placedPanels.length, inverterId);
  }, [currentPanelLayout?.engineering_snapshot, engineeringLibrary, inverterId, mixedArray, panelDirty, panelSpec, placedPanels.length]);
  const sldSheetModel = useMemo(() => {
    if (!engineering || engineering.status === "invalid") return null;
    const stringing = estimateStringing({ panelCount: placedPanels.length, panelSpec });
    if (!stringing) return null;
    return buildDesignStudioSldModel({
      engineering,
      projectName: project?.official_name || project?.lead_name || "Solar project",
      panelSpec,
      stringing,
      panelTiltDeg,
      latitudeDeg: center[1],
      longitudeDeg: center[0],
      azimuthDeg: selectedRoofMetrics?.azimuthDeg ?? displayedMetrics?.azimuthDeg ?? null,
    });
  }, [center, displayedMetrics?.azimuthDeg, engineering, panelSpec, panelTiltDeg, placedPanels.length,
    project?.lead_name, project?.official_name, selectedRoofMetrics?.azimuthDeg]);
  const stringingEstimate = sldSheetModel?.stringing ?? null;

  const areaWarning = displayedMetrics
    ? displayedMetrics.areaSqft < 100
      ? "Roof area is very small — zoom in and check the corners."
      : displayedMetrics.areaSqft > 50_000
        ? "Roof area looks too large — verify the polygon corners."
        : null
    : null;
  const canUndo = drawingRoof
    ? drawingPointCount > 0
    : panelUndoStackRef.current.length > 0 || undoStackRef.current.length > 0;
  const canRedo = drawingRoof
    ? drawingRedoRef.current.length > 0
    : panelRedoStackRef.current.length > 0 || redoStackRef.current.length > 0;

  const beginRoofDrawing = useCallback((mode: "add" | "replace") => {
    if (!mapRef.current) return;
    drawingModeRef.current = mode;
    addObstructionRef.current = null;
    setPendingObstruction(null);
    setStudioTool("select");
    studioToolRef.current = "select";
    setSelectedPanelIds([]);
    roofPolygonsRef.current.forEach((polygon) => polygon.setEditable(false));
    clearDraftOverlay();
    drawingPointsRef.current = [];
    drawingRedoRef.current = [];
    setDrawingPointCount(0);
    setDrawingMetrics(null);
    setDrawingRoof(true);
    mapRef.current.set("sol52DrawingRoof", true);
    mapRef.current.setOptions({ draggableCursor: "crosshair", disableDoubleClickZoom: true });
  }, [clearDraftOverlay]);

  const cancelRoofDrawing = useCallback(() => {
    clearDraftOverlay();
    drawingPointsRef.current = [];
    drawingRedoRef.current = [];
    setDrawingPointCount(0);
    setDrawingMetrics(null);
    setDrawingRoof(false);
    selectRoofSection(activeRoofIndexRef.current);
    mapRef.current?.set("sol52DrawingRoof", false);
    mapRef.current?.setOptions({ draggableCursor: null, disableDoubleClickZoom: false });
  }, [clearDraftOverlay, selectRoofSection]);

  const beginObstruction = useCallback(
    (type: ObstructionType) => {
      if (mobileViewOnlyRef.current) return;
      if (drawingRoof) {
        cancelRoofDrawing();
      }
      // Toggle off if same obstruction tool is already armed.
      if (pendingObstruction === type || addObstructionRef.current === type) {
        addObstructionRef.current = null;
        setPendingObstruction(null);
        setStudioTool(null);
        studioToolRef.current = null;
        mapRef.current?.setOptions({ draggableCursor: null });
        return;
      }
      setStudioTool(null);
      studioToolRef.current = null;
      setSelectedPanelIds([]);
      addObstructionRef.current = type;
      setPendingObstruction(type);
      setInspectorMode("roof");
      mapRef.current?.setOptions({ draggableCursor: "crosshair" });
      mapRef.current?.getDiv().focus();
    },
    [cancelRoofDrawing, drawingRoof, pendingObstruction]
  );

  const toggleRoofDrawing = useCallback(() => {
    if (mobileViewOnlyRef.current) return;
    if (drawingRoof) {
      cancelRoofDrawing();
      return;
    }
    setInspectorMode("roof");
    beginRoofDrawing("add");
  }, [beginRoofDrawing, cancelRoofDrawing, drawingRoof]);

  const finishRoofDrawing = useCallback(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return;
    const points = drawingPointsRef.current;
    if (points.length < 3) {
      toast.error("Add more corners", "Click at least 3 roof corners before finishing.");
      return;
    }

    const vertices: SiteCoordinate[] = points.map((point) => [point.lng, point.lat]);
    const coordinates = roofRectangle.length || roofRectangle.width
      ? buildMeasuredRectangle(vertices, roofRectangle)
      : vertices;
    if (!coordinates) {
      toast.error("Check rectangle", "Enter a positive length and width, and click a point on the width side.");
      return;
    }
    coordinates.push([...coordinates[0]]);
    const section = normalizeRoofPolygon({ type: "Polygon", coordinates: [coordinates] });
    if (!section) return;
    clearDraftOverlay();

    const sections = currentRoofRef.current
      ? roofGeometryToPolygons(currentRoofRef.current)
      : [];
    if (drawingModeRef.current === "replace" && sections[activeRoofIndexRef.current]) {
      sections[activeRoofIndexRef.current] = section;
    } else {
      sections.push(section);
      activeRoofIndexRef.current = sections.length - 1;
      setActiveRoofIndex(sections.length - 1);
    }
    const roof = polygonsToRoofGeometry(sections);
    if (!roof) return;

    roofLockedRef.current = true;
    setRoofLocked(true);
    commitRoof(roof);
    renderRoofGeometry(roof);
    drawingPointsRef.current = [];
    drawingRedoRef.current = [];
    setDrawingPointCount(0);
    setDrawingMetrics(null);
    setDrawingRoof(false);
    map.set("sol52DrawingRoof", false);
    map.setOptions({ draggableCursor: null, disableDoubleClickZoom: false });
    setRoofRectangle({ ...EMPTY_RECTANGLE_DIMENSIONS, unit: roofRectangle.unit });
    toast.success("Roof completed", "Roof stays under panels — Select / Group move ready.");
  }, [clearDraftOverlay, commitRoof, renderRoofGeometry, roofRectangle, toast]);

  const clearRoof = useCallback(() => {
    clearDraftOverlay();
    drawingPointsRef.current = [];
    drawingRedoRef.current = [];
    setDrawingPointCount(0);
    setDrawingMetrics(null);
    setDrawingRoof(false);
    mapRef.current?.set("sol52DrawingRoof", false);
    mapRef.current?.setOptions({ draggableCursor: null, disableDoubleClickZoom: false });
    const sections = currentRoofRef.current
      ? roofGeometryToPolygons(currentRoofRef.current)
      : [];
    sections.splice(activeRoofIndexRef.current, 1);
    const nextRoof = polygonsToRoofGeometry(sections);
    activeRoofIndexRef.current = Math.max(
      0,
      Math.min(activeRoofIndexRef.current, sections.length - 1)
    );
    setActiveRoofIndex(activeRoofIndexRef.current);
    commitRoof(nextRoof);
    renderRoofGeometry(nextRoof);
    if (!nextRoof && placedPanelsRef.current.length > 0) {
      setStudioTool("select");
      studioToolRef.current = "select";
      toast.info(
        "Roof removed",
        "Panels still on map — use Select or Group move. Redraw roof when ready."
      );
    }
  }, [clearDraftOverlay, commitRoof, renderRoofGeometry, toast]);

  const updateDraftAfterHistory = useCallback(() => {
    const points = drawingPointsRef.current;
    setDrawingPointCount(points.length);
    renderDraftOverlay();
    const coordinates = points.map((point) => [point.lng, point.lat]);
    if (coordinates.length < 3) {
      setDrawingMetrics(null);
      return;
    }
    coordinates.push([...coordinates[0]]);
    const roof = normalizeRoofPolygon({ type: "Polygon", coordinates: [coordinates] });
    setDrawingMetrics(roof ? calculateRoofMetrics(roof) : null);
  }, [renderDraftOverlay]);

  const undoRoof = useCallback(() => {
    if (drawingRoof) {
      const point = drawingPointsRef.current.pop();
      if (!point) return;
      drawingRedoRef.current.push(point);
      updateDraftAfterHistory();
      return;
    }
    const previous = undoStackRef.current.pop();
    if (previous === undefined) return;
    redoStackRef.current.push(
      currentRoofRef.current ? structuredClone(currentRoofRef.current) : null
    );
    applyingHistoryRef.current = true;
    commitRoof(previous ? structuredClone(previous) : null, false);
    renderRoofGeometry(previous);
    applyingHistoryRef.current = false;
    setHistoryVersion((value) => value + 1);
  }, [commitRoof, drawingRoof, renderRoofGeometry, updateDraftAfterHistory]);

  const redoRoof = useCallback(() => {
    if (drawingRoof) {
      const point = drawingRedoRef.current.pop();
      if (!point) return;
      drawingPointsRef.current.push(point);
      updateDraftAfterHistory();
      return;
    }
    const next = redoStackRef.current.pop();
    if (next === undefined) return;
    undoStackRef.current.push(
      currentRoofRef.current ? structuredClone(currentRoofRef.current) : null
    );
    applyingHistoryRef.current = true;
    commitRoof(next ? structuredClone(next) : null, false);
    renderRoofGeometry(next);
    applyingHistoryRef.current = false;
    setHistoryVersion((value) => value + 1);
  }, [commitRoof, drawingRoof, renderRoofGeometry, updateDraftAfterHistory]);

  useEffect(() => {
    finishDrawingRef.current = finishRoofDrawing;
  }, [finishRoofDrawing]);

  useEffect(() => {
    draftCornerDeleteRef.current = (index: number) => {
      if (mapRef.current?.get("sol52DrawingRoof") !== true) return;
      if (index < 0 || index >= drawingPointsRef.current.length) return;
      drawingPointsRef.current.splice(index, 1);
      drawingRedoRef.current = [];
      updateDraftAfterHistory();
    };
  }, [updateDraftAfterHistory]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "Enter" && drawingRoof) {
        event.preventDefault();
        finishRoofDrawing();
        return;
      }
      if (event.key === "Escape") {
        if (drawingRoof) {
          event.preventDefault();
          cancelRoofDrawing();
        } else if (pendingObstruction) {
          event.preventDefault();
          addObstructionRef.current = null;
          setPendingObstruction(null);
          mapRef.current?.setOptions({ draggableCursor: null });
        } else if (
          studioToolRef.current === "place_panel" ||
          studioToolRef.current === "move_group" ||
          studioToolRef.current === "select"
        ) {
          event.preventDefault();
          clearStudioToolRef.current?.();
        }
        return;
      }
      // V = Select tool (Photoshop-style)
      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "v") {
        event.preventDefault();
        setActiveStudioToolRef.current?.("select");
        return;
      }
      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selectedPanelIdsRef.current.length > 0 &&
        !drawingRoof
      ) {
        event.preventDefault();
        deleteSelectedPanelRef.current?.();
        return;
      }
      const isModifier = event.ctrlKey || event.metaKey;
      if (isModifier && event.key.toLowerCase() === "a" && !drawingRoof) {
        event.preventDefault();
        if (!roofLockedRef.current && roofPolygonsRef.current.length > 0) {
          roofLockedRef.current = true;
          setRoofLocked(true);
          roofPolygonsRef.current.forEach((polygon) =>
            polygon.setOptions({
              clickable: false,
              editable: false,
              zIndex: ROOF_Z_INDEX,
            })
          );
        }
        const unlocked = placedPanelsRef.current
          .filter((panel) => !panel.is_locked)
          .map((panel) => panel.id);
        setSelectedPanelIds(unlocked);
        setStudioTool("move_group");
        studioToolRef.current = "move_group";
        return;
      }
      if (isModifier && !event.shiftKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoStudioRef.current?.();
        return;
      }
      if (
        isModifier &&
        (event.key.toLowerCase() === "y" ||
          (event.shiftKey && event.key.toLowerCase() === "z"))
      ) {
        event.preventDefault();
        redoStudioRef.current?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cancelRoofDrawing, drawingRoof, finishRoofDrawing, pendingObstruction]);

  const toggleRoofLock = useCallback(() => {
    if (!roofPolygonRef.current) return;
    const nextLocked = !roofLockedRef.current;
    roofLockedRef.current = nextLocked;
    setRoofLocked(nextLocked);
    if (nextLocked) {
      clearRoofEditMarkers();
      roofPolygonsRef.current.forEach((polygon) =>
        polygon.setOptions({
          clickable: false,
          editable: false,
          zIndex: ROOF_Z_INDEX,
        })
      );
    } else {
      setStudioTool(null);
      studioToolRef.current = null;
      setSelectedPanelIds([]);
      selectRoofSection(activeRoofIndexRef.current);
    }
    toast.success(
      nextLocked ? "Roof locked (under panels)" : "Roof unlocked",
      nextLocked
        ? "Panels are on top — Select / Group move work normally."
        : "Drag the small corner dots to refine the roof. Lock again before moving panels."
    );
  }, [clearRoofEditMarkers, selectRoofSection, toast]);

  const flyToGps = useCallback(
    (lat: number, lng: number, label: string) => {
      const map = mapRef.current;
      if (!map || !window.google?.maps) {
        toast.error("Map not ready", "Wait for the map to load, then try again.");
        return;
      }

      const position = { lat, lng };
      setCenter([lng, lat]);
      setLatInput(String(lat));
      setLngInput(String(lng));
      setGpsPaste("");
      setMapExtraScale(GPS_FOCUS_SCALE);
      gpsMarkerRef.current?.setMap(null);
      const marker = new google.maps.Marker({
        map,
        position,
        title: `GPS point ${lat}, ${lng}`,
        clickable: false,
        zIndex: 1_000,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: "#dc2626",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeOpacity: 1,
          strokeWeight: 3,
        },
      });
      gpsMarkerRef.current = marker;
      void centerSatelliteMapOnGps(map, position, MAP_MAX_ZOOM, () =>
        mapRef.current === map && gpsMarkerRef.current === marker
      );
      toast.success("Location set", label);
    },
    [toast]
  );

  const locateMe = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error("Location unavailable", "This browser does not provide GPS.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => flyToGps(coords.latitude, coords.longitude, "Current GPS applied."),
      (error) => toast.error("GPS failed", error.message),
      { enableHighAccuracy: true, timeout: 15_000 }
    );
  }, [flyToGps, toast]);

  /** Zoom out ke baad roof / panels pe wapas — toolbar “Find design”. */
  const focusOnDesign = useCallback(() => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) {
      toast.error("Map not ready", "Wait for the map to load, then try again.");
      return;
    }
    setMapExtraScale(1);

    const bounds = new google.maps.LatLngBounds();
    let hasPoint = false;
    const roof = currentRoofRef.current;

    if (roof) {
      for (const section of roofGeometryToPolygons(roof)) {
        for (const [lng, lat] of section.coordinates[0].slice(0, -1)) {
          bounds.extend({ lat, lng });
          hasPoint = true;
        }
      }
    }
    for (const panel of placedPanelsRef.current) {
      for (const [lng, lat] of panel.footprint_geojson.coordinates[0]?.slice(0, -1) ?? []) {
        bounds.extend({ lat, lng });
        hasPoint = true;
      }
    }

    if (hasPoint) {
      map.fitBounds(bounds, 72);
      google.maps.event.addListenerOnce(map, "idle", () => {
        const z = map.getZoom();
        if (typeof z === "number" && z > 21) map.setZoom(21);
      });
      toast.success("Design found", "Map centered on your roof / panels.");
      return;
    }

    const [lng, lat] = center;
    if (lng !== DEFAULT_CENTER[0] || lat !== DEFAULT_CENTER[1]) {
      map.panTo({ lat, lng });
      map.setZoom(20);
      toast.success("Site location", "Map moved to project center.");
      return;
    }

    toast.info("No design yet", "Draw a roof first, or use GPS / Go to location.");
  }, [center, toast]);

  const goToLatLng = useCallback(() => {
    const point = gpsPaste.trim() ? parseLatLngText(gpsPaste) : parseSeparateLatLng(latInput, lngInput);
    if (!point) {
      toast.error(
        "Invalid coordinates",
        "Enter both coordinates, or paste 24.576354, 80.836641 or Lat 24.576354, Long 80.836641."
      );
      return;
    }
    flyToGps(
      point.lat,
      point.lng,
      point.source === "stamp" ? "GPS stamp applied." : "Coordinates applied."
    );
  }, [flyToGps, gpsPaste, latInput, lngInput, toast]);

  const onGpsPhotoSelected = useCallback(
    async (file: File | null) => {
      if (!file) return;
      setGpsBusy(true);
      try {
        const fromExif = await extractGpsFromImageFile(file);
        if (fromExif) {
          flyToGps(fromExif.lat, fromExif.lng, "GPS read from photo EXIF.");
          return;
        }
        toast.error(
          "No GPS in photo",
          "WhatsApp often removes EXIF. Open the photo, copy Lat/Long from the stamp, and paste below."
        );
      } catch (error) {
        toast.error("Photo GPS failed", error instanceof Error ? error.message : "Could not read photo.");
      } finally {
        setGpsBusy(false);
        if (photoInputRef.current) photoInputRef.current.value = "";
      }
    },
    [flyToGps, toast]
  );

  const searchLocation = useCallback(async () => {
    const query = searchText.trim();
    if (!query || !googleMapsKey || !window.google?.maps) return;
    setSearching(true);
    try {
      const geocoder = new google.maps.Geocoder();
      const response = await geocoder.geocode({ address: query, region: "IN" });
      const location = response.results[0]?.geometry.location;
      if (!location) throw new Error("Location not found.");
      const found: [number, number] = [location.lng(), location.lat()];
      setCenter(found);
      mapRef.current?.panTo(location);
      mapRef.current?.setZoom(20);
    } catch (error) {
      toast.error("Search failed", error instanceof Error ? error.message : "Location not found.");
    } finally {
      setSearching(false);
    }
  }, [googleMapsKey, searchText, toast]);

  const runAutoLayout = useCallback(
    (overrides?: {
      orientation?: PanelOrientation;
      mountingType?: PanelMountingType;
      tiltDeg?: number;
      /** Soften toasts when re-packing after orientation/mounting toggle. */
      quiet?: boolean;
    }) => {
      if (mobileViewOnlyRef.current) return;
      if (!state.roof) {
        toast.error("Draw roof first", "Complete at least one roof section before auto layout.");
        return;
      }
      const orientation = overrides?.orientation ?? panelOrientation;
      const mounting = overrides?.mountingType ?? mountingType;
      const tilt = overrides?.tiltDeg ?? panelTiltDeg;
      const lengthM = moduleLengthForOrientationM(
        panelSpec.width_mm,
        panelSpec.height_mm,
        orientation
      );
      const pitchM = recommendedRowPitchM({
        tiltDeg: tilt,
        moduleLengthM: lengthM,
        latitudeDeg: center[1],
        mounting,
      });

      setPacking(true);
      try {
        // Only keep locked panels; unlocked are cleared and re-packed (avoids old overlap on tanks).
        const lockedPanels = placedPanels.filter((panel) => panel.is_locked);
        const result = autoPackPanels({
          roof: state.roof,
          obstructions: state.obstructions,
          panelSpec,
          orientation,
          setbackFt: panelSetbackFt,
          mountingType: mounting,
          tiltDeg: tilt,
          rowPitchM: mounting === "flush" ? undefined : pitchM,
          walkwayFt: panelWalkwayFt,
          obstructionClearanceFt,
          preservePanels: lockedPanels,
          packMode,
          targetKw: packMode === "target_kw" ? targetKw : undefined,
        });
        pushPanelHistory(placedPanels);
        setPlacedPanels(result.panels);
        setPanelMetrics({
          remainingAreaSqft: result.remainingAreaSqft,
          coveragePct: result.coveragePct,
        });
        setMaxCapacity({
          maxPanelCount: result.maxPanelCount,
          maxDcCapacityKw: result.maxDcCapacityKw,
        });
        setSelectedPanelIds([]);
        setPanelDirty(true);
        if (result.panelCount === 0) {
          toast.error(
            "No panels fit",
            "Roof too small for this module, or setback is high. Try setback 0–1 ft, or Landscape."
          );
        } else if (overrides?.quiet) {
          const label =
            orientation === "east_west"
              ? "East-West layout"
              : orientation === "landscape"
                ? "Landscape layout"
                : "Portrait layout";
          toast.success(
            label,
            `${result.panelCount} panels · ${result.dcCapacityKw.toFixed(2)} kW DC`
          );
        } else if (
          packMode === "target_kw" &&
          result.dcCapacityKw + 0.01 < targetKw &&
          result.maxDcCapacityKw + 0.01 < targetKw
        ) {
          toast.error(
            "Target exceeds roof",
            `Max ~${result.maxDcCapacityKw.toFixed(2)} kW on this roof. Placed ${result.panelCount} panels (${result.dcCapacityKw.toFixed(2)} kW).`
          );
        } else if (packMode === "target_kw" && result.dcCapacityKw + 0.05 < targetKw) {
          toast.success(
            "Partial target",
            `${result.panelCount} panels · ${result.dcCapacityKw.toFixed(2)} kW (max ${result.maxDcCapacityKw.toFixed(2)} kW)`
          );
        } else {
          toast.success(
            "Panels placed",
            `${result.panelCount} panels · ${result.dcCapacityKw.toFixed(2)} kW DC` +
              (packMode === "target_kw" ? ` · target ${targetKw} kW` : " · fill max")
          );
        }
      } catch (error) {
        toast.error(
          "Auto layout failed",
          error instanceof Error ? error.message : "Could not pack panels on this roof."
        );
      } finally {
        setPacking(false);
      }
    },
    [
      center,
      obstructionClearanceFt,
      packMode,
      panelOrientation,
      panelSetbackFt,
      panelSpec,
      panelTiltDeg,
      panelWalkwayFt,
      mountingType,
      placedPanels,
      pushPanelHistory,
      state.obstructions,
      state.roof,
      targetKw,
      toast,
    ]
  );

  const applyPanelOrientation = useCallback(
    (orientation: PanelOrientation) => {
      if (orientation === panelOrientation) return;
      setPanelOrientation(orientation);
      setPanelDirty(true);
      if (placedPanels.length > 0 && state.roof) {
        runAutoLayout({ orientation, quiet: true });
      }
    },
    [panelOrientation, placedPanels.length, runAutoLayout, state.roof]
  );

  const applyPanelTilt = useCallback(
    (tilt: number) => {
      const next = Math.max(0, Math.min(60, Math.round(tilt)));
      setPanelTiltDeg(next);
      setTiltManual(true);
      setPanelDirty(true);
      if (placedPanels.length > 0 && state.roof) {
        runAutoLayout({ tiltDeg: next, quiet: true });
      }
    },
    [placedPanels.length, runAutoLayout, state.roof]
  );

  const applySafetyProfile = useCallback(
    (id: SafetyProfileId, opts?: { quiet?: boolean }) => {
      const profile = resolveSafetyProfile(id);
      setSafetyProfileId(id);
      setPanelSetbackFt(profile.edgeSetbackFt);
      setPanelWalkwayFt(profile.walkwayFt);
      setObstructionClearanceFt(profile.obstructionClearanceFt);
      setPanelDirty(true);
      if (!opts?.quiet && placedPanels.length > 0 && state.roof) {
        runAutoLayout({ quiet: true });
      }
    },
    [placedPanels.length, runAutoLayout, state.roof]
  );

  const applyRoofTypeAdvice = useCallback(
    (nextRoofType: string) => {
      const normalized = normalizeRoofTypeKey(nextRoofType);
      setRoofType(normalized);
      const advice = advisePackingForRoofType(normalized);
      setMountingType(advice.preferredMounting);
      setPanelSetbackFt(advice.defaultSetbackFt);
      if (!advice.allowEastWest && panelOrientation === "east_west") {
        setPanelOrientation("portrait");
      }
      setPanelDirty(true);
      if (placedPanels.length > 0 && state.roof) {
        runAutoLayout({
          mountingType: advice.preferredMounting,
          orientation: !advice.allowEastWest && panelOrientation === "east_west" ? "portrait" : undefined,
          quiet: true,
        });
      }
    },
    [panelOrientation, placedPanels.length, runAutoLayout, state.roof]
  );

  useEffect(() => {
    if (!state.roof) {
      setMaxCapacity({ maxPanelCount: 0, maxDcCapacityKw: 0 });
      return;
    }
    try {
      const estimate = estimateMaxDcCapacity({
        roof: state.roof,
        obstructions: state.obstructions,
        panelSpec,
        orientation: panelOrientation,
        setbackFt: panelSetbackFt,
        mountingType,
        tiltDeg: panelTiltDeg,
        rowPitchM: mountingType === "flush" ? undefined : rowPitchM,
        walkwayFt: panelWalkwayFt,
        obstructionClearanceFt,
        preservePanels: [],
      });
      setMaxCapacity({
        maxPanelCount: estimate.maxPanelCount,
        maxDcCapacityKw: estimate.maxDcCapacityKw,
      });
    } catch {
      // ignore estimate errors while drawing
    }
  }, [
    mountingType,
    obstructionClearanceFt,
    panelOrientation,
    panelSetbackFt,
    panelSpec,
    panelTiltDeg,
    panelWalkwayFt,
    rowPitchM,
    state.obstructions,
    state.roof,
  ]);

  const clearPanels = useCallback(() => {
    if (mobileViewOnlyRef.current) return;
    if (placedPanels.length === 0) return;
    pushPanelHistory(placedPanels);
    setPlacedPanels([]);
    setSelectedPanelIds([]);
    setPanelMetrics({ remainingAreaSqft: 0, coveragePct: 0 });
    setPanelDirty(true);
  }, [placedPanels, pushPanelHistory]);

  /** Rotate selected panels ±5° (west / east). Locked selection is skipped. */
  const rotatePlant = useCallback(
    (deltaDeg: number) => {
      if (mobileViewOnlyRef.current) return;
      const current = placedPanelsRef.current;
      const selectedIds = selectedPanelIdsRef.current;
      if (selectedIds.length === 0) {
        toast.error("Select panels first", "Click panels to select, then rotate west/east.");
        return;
      }
      const rotatable = selectedIds.filter((id) => {
        const panel = current.find((p) => p.id === id);
        return panel && !panel.is_locked;
      });
      if (rotatable.length === 0) {
        toast.error("Selected panels locked", "Unlock selected panels to rotate them.");
        return;
      }
      const next = rotatePlacedPanels(current, deltaDeg, rotatable);
      if (next === current) return;
      pushPanelHistory(current);
      setPlacedPanels(next);
      if (state.roof) {
        setPanelMetrics(computePanelCoverageMetrics(state.roof, next));
      }
      setPanelDirty(true);
      const dir = deltaDeg < 0 ? "west" : "east";
      toast.success(
        `${rotatable.length} panel${rotatable.length === 1 ? "" : "s"} rotated ${Math.abs(deltaDeg)}° ${dir}`,
        "Nudge panels if needed. Small east/west yaw (~1–3% generation) is fine."
      );
    },
    [pushPanelHistory, state.roof, toast]
  );

  const deleteSelectedPanel = useCallback(() => {
    if (mobileViewOnlyRef.current) return;
    const ids = selectedPanelIdsRef.current;
    if (ids.length === 0) return;
    pushPanelHistory(placedPanelsRef.current);
    setPlacedPanels((current) => {
      const next = current.filter((panel) => !ids.includes(panel.id));
      if (state.roof) {
        setPanelMetrics(computePanelCoverageMetrics(state.roof, next));
      } else {
        setPanelMetrics({ remainingAreaSqft: 0, coveragePct: 0 });
      }
      return next;
    });
    setSelectedPanelIds([]);
    setPanelDirty(true);
  }, [pushPanelHistory, state.roof]);

  const acceptPlacement = useCallback((panels: PlacedPanel[], anchors: PlacedPanel[]) => {
    if (!state.roof) return null;
    const areas = buildBuildablePolygons(state.roof, state.obstructions, panelSetbackFt + panelWalkwayFt * 0.25, obstructionClearanceFt);
    const result = validatePanelChanges(areas, panels, anchors);
    if (result.error) toast.error("Panel does not fit", result.error);
    return result.panels ?? null;
  }, [obstructionClearanceFt, panelSetbackFt, panelWalkwayFt, state.obstructions, state.roof, toast]);

  useEffect(() => { placementRef.current = acceptPlacement; }, [acceptPlacement]);

  /** Duplicate selected panels with a small NE offset so copies are visible. */
  const duplicateSelectedPanels = useCallback(() => {
    if (mobileViewOnlyRef.current) return;
    const ids = selectedPanelIdsRef.current;
    if (ids.length === 0) {
      toast.error("Select panels first", "Click a panel, then Duplicate.");
      return;
    }
    const current = placedPanelsRef.current;
    const selected = current.filter((panel) => ids.includes(panel.id));
    if (selected.length === 0) return;

    const stamp = Date.now();
    const candidateCopies: PlacedPanel[] = selected.map((panel, index) => {
      const c = footprintCentroid(panel.footprint_geojson);
      const lat = c?.lat ?? 20;
      const eastM = (Math.max(panelSpec.width_mm, panelSpec.height_mm) / 1000 + 0.025) * (index + 1);
      const northM = 0;
      const dLat = northM / 110_540;
      const dLng = eastM / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
      return {
        ...panel,
        id: `p-dup-${stamp}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        footprint_geojson: translateFootprint(panel.footprint_geojson, dLng, dLat),
        is_locked: false,
        is_manually_placed: true,
        row_index: panel.row_index,
        col_index: panel.col_index + 1,
      };
    });

    const copies = acceptPlacement(candidateCopies, current);
    if (!copies) return;
    pushPanelHistory(current);
    const next = [...current, ...copies];
    setPlacedPanels(next);
    if (state.roof) {
      setPanelMetrics(computePanelCoverageMetrics(state.roof, next));
    }
    setSelectedPanelIds(copies.map((panel) => panel.id));
    setPanelDirty(true);
    toast.success(
      `Duplicated ${copies.length} panel${copies.length === 1 ? "" : "s"}`,
      "Copies are selected — drag to place. Snap (magnet) helps align."
    );
  }, [acceptPlacement, panelSpec.height_mm, panelSpec.width_mm, pushPanelHistory, state.roof, toast]);

  const placeManualPanelAt = useCallback(
    (latLng: google.maps.LatLng) => {
      if (!state.roof) {
        toast.error("Draw roof first", "Complete a roof section before placing panels.");
        return;
      }
      try {
        const roofFeature =
          state.roof.type === "Polygon"
            ? polygon(state.roof.coordinates)
            : multiPolygon(state.roof.coordinates);
        if (
          !booleanPointInPolygon(
            point([latLng.lng(), latLng.lat()]),
            roofFeature as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>
          )
        ) {
          toast.error("Outside roof", "Panel sirf roof ke andar place / snap hota hai.");
          return;
        }
      } catch {
        // if turf fails, still allow place
      }
      const panel = createManualPanelAt({
        lng: latLng.lng(),
        lat: latLng.lat(),
        panelSpec,
        orientation: panelOrientation,
        sectionIndex: activeRoofIndexRef.current,
      });
      if (!panel) {
        toast.error("Could not place panel", "Try zooming in and clicking again.");
        return;
      }
      const footprint =
        snapEnabledRef.current && placedPanelsRef.current.length > 0
          ? snapNewPanelFootprint({
              footprint: panel.footprint_geojson,
              anchors: placedPanelsRef.current,
              panelSpec,
              orientation: panelOrientation,
              panelGapMm: 20,
            })
          : panel.footprint_geojson;
      const validated = acceptPlacement([{ ...panel, footprint_geojson: footprint }], placedPanelsRef.current);
      const nextPanel = validated?.[0];
      if (!nextPanel) return;
      pushPanelHistory(placedPanelsRef.current);
      const next = [...placedPanelsRef.current, nextPanel];
      setPlacedPanels(next);
      setSelectedPanelIds([nextPanel.id]);
      setPanelDirty(true);
      if (state.roof) {
        setPanelMetrics(computePanelCoverageMetrics(state.roof, next));
      }
    },
    [acceptPlacement, panelOrientation, panelSpec, pushPanelHistory, state.roof, toast]
  );

  useEffect(() => {
    placePanelRef.current = placeManualPanelAt;
  }, [placeManualPanelAt]);

  const undoStudio = useCallback(() => {
    if (drawingRoof) {
      undoRoof();
      return;
    }
    if (panelUndoStackRef.current.length > 0) {
      undoPanels();
      return;
    }
    undoRoof();
  }, [drawingRoof, undoPanels, undoRoof]);

  const redoStudio = useCallback(() => {
    if (drawingRoof) {
      redoRoof();
      return;
    }
    if (panelRedoStackRef.current.length > 0) {
      redoPanels();
      return;
    }
    redoRoof();
  }, [drawingRoof, redoPanels, redoRoof]);

  useEffect(() => {
    undoStudioRef.current = undoStudio;
    redoStudioRef.current = redoStudio;
    deleteSelectedPanelRef.current = deleteSelectedPanel;
  }, [deleteSelectedPanel, redoStudio, undoStudio]);

  const clearStudioTool = useCallback(() => {
    setStudioTool(null);
    studioToolRef.current = null;
    setSelectedPanelIds([]);
    addObstructionRef.current = null;
    setPendingObstruction(null);
    mapRef.current?.setOptions({ draggableCursor: null });
  }, []);

  const setActiveStudioTool = useCallback(
    (tool: StudioTool) => {
      if (mobileViewOnlyRef.current && tool !== "select") return;
      if (drawingRoof) {
        cancelRoofDrawing();
      }
      addObstructionRef.current = null;
      setPendingObstruction(null);

      // Same tool again → fully unselect (idle). Do NOT force Select on.
      if (studioToolRef.current === tool) {
        clearStudioTool();
        return;
      }

      // Panel tools need roof locked underneath so it never steals clicks.
      if (!roofLockedRef.current && roofPolygonsRef.current.length > 0) {
        roofLockedRef.current = true;
        setRoofLocked(true);
        clearRoofEditMarkers();
        roofPolygonsRef.current.forEach((polygon) =>
          polygon.setOptions({
            clickable: false,
            editable: false,
            zIndex: ROOF_Z_INDEX,
          })
        );
      }

      setStudioTool(tool);
      studioToolRef.current = tool;
      const modeHint = inspectorModeForStudioTool(tool);
      if (modeHint) setInspectorMode(modeHint);
      if (tool === "move_group") {
        const unlocked = placedPanelsRef.current
          .filter((panel) => !panel.is_locked)
          .map((panel) => panel.id);
        setSelectedPanelIds(unlocked);
      }
      // Keep current selection when switching to Select (V) — including multi/group.
      mapRef.current?.setOptions({
        draggableCursor:
          tool === "place_panel" ? "crosshair" : tool === "move_group" ? "move" : null,
      });
    },
    [cancelRoofDrawing, clearRoofEditMarkers, clearStudioTool, drawingRoof]
  );

  useEffect(() => {
    setActiveStudioToolRef.current = setActiveStudioTool;
    clearStudioToolRef.current = clearStudioTool;
  }, [clearStudioTool, setActiveStudioTool]);

  // Phone view-only: drop any armed edit tools.
  useEffect(() => {
    if (!mobileViewOnly) return;
    clearStudioTool();
    if (drawingRoof) cancelRoofDrawing();
  }, [cancelRoofDrawing, clearStudioTool, drawingRoof, mobileViewOnly]);

  /** Snap is a toggle, not a draw tool — never leave roof-draw / place modes on. */
  const toggleSnap = useCallback(() => {
    if (mobileViewOnlyRef.current) return;
    if (drawingRoof) {
      cancelRoofDrawing();
    }
    addObstructionRef.current = null;
    setPendingObstruction(null);
    setStudioTool(null);
    studioToolRef.current = null;
    mapRef.current?.setOptions({ draggableCursor: null });
    setSnapEnabled((value) => !value);
  }, [cancelRoofDrawing, drawingRoof]);

  const cycleMapType = useCallback(() => {
    const order: Array<"roadmap" | "hybrid" | "satellite"> = ["hybrid", "satellite", "roadmap"];
    const current = mapRef.current?.getMapTypeId() as string | undefined;
    const idx = order.indexOf(
      current === "roadmap" || current === "hybrid" || current === "satellite"
        ? current
        : mapTypeId
    );
    const next = order[(idx + 1) % order.length]!;
    mapRef.current?.setMapTypeId(next);
    setMapTypeId(next);
  }, [mapTypeId]);

  useEffect(() => {
    mapExtraScaleRef.current = mapExtraScale;
    const map = mapRef.current;
    if (!map) return;
    // Optical magnify breaks map pointer math — lock pan/zoom gestures while active.
    map.setOptions({
      gestureHandling: mapExtraScale > 1 ? "none" : "greedy",
      draggable: mapExtraScale <= 1,
      scrollwheel: mapExtraScale <= 1,
      maxZoom: MAP_MAX_ZOOM,
      isFractionalZoomEnabled: true,
    });
    // Re-bind OverlayView so getProjection() is fresh under CSS scale.
    if (mapExtraScale > 1 && projectionOverlayRef.current) {
      const overlay = projectionOverlayRef.current;
      overlay.setMap(null);
      overlay.setMap(map);
    }
  }, [mapExtraScale]);

  const zoomBy = useCallback(
    (delta: number) => {
      const map = mapRef.current;
      if (!map) return;
      map.setOptions({ maxZoom: MAP_MAX_ZOOM, minZoom: 3, isFractionalZoomEnabled: true });
      const zoom = map.getZoom() ?? 18;
      const inOptical =
        mapExtraScaleRef.current > 1 || zoom >= MAP_OPTICAL_FROM - 0.05;

      if (delta > 0) {
        if (!inOptical) {
          const before = zoom;
          const step = zoom >= MAP_OPTICAL_FROM - 1 ? 0.5 : 1;
          const target = Math.min(MAP_MAX_ZOOM, zoom + step);
          map.setZoom(target);
          // If Google clamped (common on India satellite ~20), jump to optical.
          window.setTimeout(() => {
            const after = map.getZoom() ?? before;
            if (after <= before + 0.05) {
              setMapExtraScale((scale) =>
                Math.min(MAP_EXTRA_SCALE_MAX, +(Math.max(scale, 1) + MAP_EXTRA_SCALE_STEP).toFixed(2))
              );
            }
          }, 40);
          return;
        }
        setMapExtraScale((scale) => {
          const next = Math.min(MAP_EXTRA_SCALE_MAX, +(scale + MAP_EXTRA_SCALE_STEP).toFixed(2));
          if (next === scale) {
            toast.error(
              "Max zoom",
              `Design magnify max (${MAP_EXTRA_SCALE_MAX}×) pe pahunch gaye. Zoom out (−) se pehle kam karo.`
            );
          }
          return next;
        });
        return;
      }

      // Zoom out: unwind optical scale first, then native zoom.
      if (mapExtraScaleRef.current > 1) {
        setMapExtraScale((scale) => Math.max(1, +(scale - MAP_EXTRA_SCALE_STEP).toFixed(2)));
        return;
      }
      map.setZoom(Math.max(3, zoom - (zoom >= MAP_OPTICAL_FROM - 1 ? 0.5 : 1)));
    },
    [toast]
  );

  zoomByRef.current = zoomBy;

  /** Mouse wheel continues into Design magnify after Google satellite stops. */
  useEffect(() => {
    const el = mapViewportEl;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      const map = mapRef.current;
      if (!map) return;
      const zoom = map.getZoom() ?? 18;
      const atOptical =
        mapExtraScaleRef.current > 1 || zoom >= MAP_OPTICAL_FROM - 0.05;
      if (!atOptical) return;
      event.preventDefault();
      event.stopPropagation();
      zoomByRef.current(event.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [mapViewportEl]);

  /**
   * iPad / touch: pinch past Google tile max → same Design magnify as desktop wheel.
   * Capture phase so it works under the optical hit overlay.
   */
  useEffect(() => {
    const el = mapViewportEl;
    if (!el) return;

    type PinchState = {
      startDist: number;
      startScale: number;
      startZoom: number;
      lastScale: number;
      hijack: boolean;
    };
    let pinch: PinchState | null = null;

    const touchDistance = (touches: TouchList) => {
      if (touches.length < 2) return 0;
      const a = touches[0]!;
      const b = touches[1]!;
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };

    const shouldHijackPinch = (zoom: number) =>
      mapExtraScaleRef.current > 1 || zoom >= MAP_PINCH_OPTICAL_FROM - 0.05;

    const applyOpticalScale = (next: number) => {
      const clamped = Math.min(MAP_EXTRA_SCALE_MAX, Math.max(1, +next.toFixed(2)));
      if (Math.abs(clamped - mapExtraScaleRef.current) < 0.05) return;
      setMapExtraScale(clamped);
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) {
        if (event.touches.length < 2) {
          pinch = null;
          pinchZoomActiveRef.current = false;
        }
        return;
      }
      /** Cancel one-finger optical pan/drag so pinch can take over. */
      opticalPointerRef.current = null;
      draggingPanelIdRef.current = null;
      const map = mapRef.current;
      const zoom = map?.getZoom() ?? 18;
      const startDist = touchDistance(event.touches);
      if (startDist < 10) return;
      pinch = {
        startDist,
        startScale: Math.max(1, mapExtraScaleRef.current),
        startZoom: zoom,
        lastScale: Math.max(1, mapExtraScaleRef.current),
        hijack: shouldHijackPinch(zoom),
      };
      if (pinch.hijack) {
        pinchZoomActiveRef.current = true;
        event.preventDefault();
      }
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!pinch || event.touches.length !== 2) return;
      const map = mapRef.current;
      if (!map) return;
      const dist = touchDistance(event.touches);
      if (dist < 10 || pinch.startDist < 10) return;
      const ratio = dist / pinch.startDist;
      const zoom = map.getZoom() ?? pinch.startZoom;

      if (!pinch.hijack) {
        // Enter Design magnify when Google stops increasing zoom while pinching in.
        if (ratio > 1.12 && zoom >= MAP_PINCH_OPTICAL_FROM - 0.5) {
          const before = zoom;
          map.setOptions({ maxZoom: MAP_MAX_ZOOM, isFractionalZoomEnabled: true });
          map.setZoom(Math.min(MAP_MAX_ZOOM, zoom + 0.5));
          window.setTimeout(() => {
            const after = map.getZoom() ?? before;
            if (after <= before + 0.08) {
              pinchZoomActiveRef.current = true;
              if (pinch) pinch.hijack = true;
              applyOpticalScale(1 + (ratio - 1) * 1.5);
            }
          }, 50);
        }
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      pinchZoomActiveRef.current = true;

      if (ratio >= 1) {
        map.setZoom(Math.min(MAP_MAX_ZOOM, Math.max(zoom, MAP_OPTICAL_FROM)));
        const next = Math.min(MAP_EXTRA_SCALE_MAX, pinch.startScale * ratio);
        if (Math.abs(next - pinch.lastScale) >= 0.08) {
          pinch.lastScale = next;
          applyOpticalScale(next);
        }
        return;
      }

      // Pinch out — unwind optical first, then ease native zoom.
      const next = pinch.startScale * ratio;
      if (next > 1.05) {
        if (Math.abs(next - pinch.lastScale) >= 0.08) {
          pinch.lastScale = next;
          applyOpticalScale(next);
        }
        return;
      }
      if (mapExtraScaleRef.current > 1) {
        applyOpticalScale(1);
        pinch.lastScale = 1;
        pinch.startScale = 1;
        pinch.startDist = dist;
        return;
      }
      const nativeTarget = Math.max(3, pinch.startZoom - (1 - ratio) * 4);
      if (Math.abs((map.getZoom() ?? nativeTarget) - nativeTarget) > 0.15) {
        map.setZoom(nativeTarget);
      }
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) {
        pinch = null;
        pinchZoomActiveRef.current = false;
      }
    };

    // WebKit / iPad Safari also fires gesture* for pinch (page-zoom prevention).
    let gestureBase = 1;
    const onGestureStart = (event: Event) => {
      const zoom = mapRef.current?.getZoom() ?? 18;
      gestureBase = Math.max(1, mapExtraScaleRef.current);
      if (shouldHijackPinch(zoom)) {
        event.preventDefault();
        pinchZoomActiveRef.current = true;
      }
    };
    const onGestureChange = (event: Event) => {
      const ge = event as Event & { scale?: number };
      const zoom = mapRef.current?.getZoom() ?? 18;
      const scale = typeof ge.scale === "number" ? ge.scale : 1;
      if (!shouldHijackPinch(zoom) && !(scale > 1.1 && zoom >= MAP_PINCH_OPTICAL_FROM - 0.5)) {
        return;
      }
      event.preventDefault();
      pinchZoomActiveRef.current = true;
      mapRef.current?.setZoom(Math.min(MAP_MAX_ZOOM, Math.max(zoom, MAP_OPTICAL_FROM)));
      applyOpticalScale(gestureBase * scale);
    };
    const onGestureEnd = () => {
      pinchZoomActiveRef.current = false;
    };

    el.addEventListener("touchstart", onTouchStart, { passive: false, capture: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false, capture: true });
    el.addEventListener("touchend", onTouchEnd, { capture: true });
    el.addEventListener("touchcancel", onTouchEnd, { capture: true });
    el.addEventListener("gesturestart", onGestureStart, { passive: false } as AddEventListenerOptions);
    el.addEventListener("gesturechange", onGestureChange, { passive: false } as AddEventListenerOptions);
    el.addEventListener("gestureend", onGestureEnd);

    return () => {
      el.removeEventListener("touchstart", onTouchStart, true);
      el.removeEventListener("touchmove", onTouchMove, true);
      el.removeEventListener("touchend", onTouchEnd, true);
      el.removeEventListener("touchcancel", onTouchEnd, true);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
      pinchZoomActiveRef.current = false;
    };
  }, [mapViewportEl]);

  useEffect(() => {
    mapViewportElRef.current = mapViewportEl;
  }, [mapViewportEl]);

  /**
   * CSS `transform: scale()` + transform-origin center.
   * Always derive layout pixels from the viewport center — do NOT use the scaled
   * getBoundingClientRect alone (can disagree with Maps container projection).
   */
  const clientToLayoutPixel = useCallback((clientX: number, clientY: number) => {
    const map = mapRef.current;
    const viewport = mapViewportElRef.current;
    if (!map || !viewport) return null;
    const scale = Math.max(1, mapExtraScaleRef.current);
    const vr = viewport.getBoundingClientRect();
    const mapDiv = map.getDiv();
    const layoutW = mapDiv.clientWidth || viewport.clientWidth || vr.width;
    const layoutH = mapDiv.clientHeight || viewport.clientHeight || vr.height;
    if (layoutW < 1 || layoutH < 1) return null;
    const cx = vr.left + vr.width / 2;
    const cy = vr.top + vr.height / 2;
    return {
      x: layoutW / 2 + (clientX - cx) / scale,
      y: layoutH / 2 + (clientY - cy) / scale,
      layoutW,
      layoutH,
      scale,
      cx,
      cy,
    };
  }, []);

  const layoutPixelToLatLng = useCallback((mapX: number, mapY: number) => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return null;
    const overlayProj = projectionOverlayRef.current?.getProjection();
    const center = map.getCenter();
    if (!overlayProj || !center) return null;
    const anchor = overlayProj.fromLatLngToDivPixel(center);
    if (!anchor) return null;
    const div = map.getDiv();
    // Maps' container pixel conversions account for the transformed DOM
    // bounds. Pane offsets relative to the map center stay in layout pixels.
    return overlayProj.fromDivPixelToLatLng(new google.maps.Point(
      anchor.x + mapX - div.clientWidth / 2,
      anchor.y + mapY - div.clientHeight / 2
    ));
  }, []);

  const clientToLatLngOptical = useCallback(
    (clientX: number, clientY: number) => {
      const layout = clientToLayoutPixel(clientX, clientY);
      if (!layout) return null;
      return layoutPixelToLatLng(layout.x, layout.y);
    },
    [clientToLayoutPixel, layoutPixelToLatLng]
  );

  /** Layout-pixel drag delta → lat/lng delta (projection, else bounds). */
  const layoutDeltaToLatLngDelta = useCallback(
    (originX: number, originY: number, dx: number, dy: number) => {
      const a = layoutPixelToLatLng(originX, originY);
      const b = layoutPixelToLatLng(originX + dx, originY + dy);
      if (a && b) {
        return { dLat: b.lat() - a.lat(), dLng: b.lng() - a.lng() };
      }
      const map = mapRef.current;
      const bounds = map?.getBounds();
      if (!map || !bounds) return null;
      const mapDiv = map.getDiv();
      const w = mapDiv.clientWidth || 1;
      const h = mapDiv.clientHeight || 1;
      const ne = bounds.getNorthEast();
      const sw = bounds.getSouthWest();
      return {
        dLng: (dx / w) * (ne.lng() - sw.lng()),
        dLat: -(dy / h) * (ne.lat() - sw.lat()),
      };
    },
    [layoutPixelToLatLng]
  );

  const latLngToLayoutPoint = useCallback((lat: number, lng: number) => {
    const map = mapRef.current;
    if (!map || !window.google?.maps) return null;

    const overlayProj = projectionOverlayRef.current?.getProjection();
    const center = map.getCenter();
    if (!overlayProj || !center) return null;
    const anchor = overlayProj.fromLatLngToDivPixel(center);
    const projected = overlayProj.fromLatLngToDivPixel(new google.maps.LatLng(lat, lng));
    if (!anchor || !projected) return null;
    const div = map.getDiv();
    return {
      x: div.clientWidth / 2 + projected.x - anchor.x,
      y: div.clientHeight / 2 + projected.y - anchor.y,
    };
  }, []);

  const findPanelAtLatLng = useCallback((latLng: google.maps.LatLng) => {
    const pt = point([latLng.lng(), latLng.lat()]);
    const panels = placedPanelsRef.current;
    for (let i = panels.length - 1; i >= 0; i -= 1) {
      const panel = panels[i]!;
      try {
        if (booleanPointInPolygon(pt, polygon(panel.footprint_geojson.coordinates))) {
          return panel;
        }
      } catch {
        /* ignore invalid ring */
      }
    }
    return null;
  }, []);

  const findPanelAtClient = useCallback(
    (clientX: number, clientY: number, touch: boolean) => {
      const layout = clientToLayoutPixel(clientX, clientY);
      if (!layout) {
        const latLng = clientToLatLngOptical(clientX, clientY);
        return latLng ? findPanelAtLatLng(latLng) : null;
      }

      const { layoutW, layoutH, scale, cx, cy } = layout;

      const pointInRing = (x: number, y: number, ring: Array<{ x: number; y: number }>) => {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const xi = ring[i]!.x;
          const yi = ring[i]!.y;
          const xj = ring[j]!.x;
          const yj = ring[j]!.y;
          const dy = yj - yi;
          if (dy !== 0 && (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / dy + xi) {
            inside = !inside;
          }
        }
        return inside;
      };

      const toScreen = (lat: number, lng: number) => {
        const p = latLngToLayoutPoint(lat, lng);
        if (!p) return null;
        return {
          x: cx + (p.x - layoutW / 2) * scale,
          y: cy + (p.y - layoutH / 2) * scale,
        };
      };

      const panels = placedPanelsRef.current;
      let nearEdge: { panel: PlacedPanel; distance: number } | null = null;

      for (let i = panels.length - 1; i >= 0; i -= 1) {
        const panel = panels[i]!;
        const ring = panel.footprint_geojson.coordinates[0];
        if (!ring || ring.length < 3) continue;

        const screenRing: Array<{ x: number; y: number }> = [];
        let ok = true;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let k = 0; k < ring.length - 1; k += 1) {
          const coord = ring[k]!;
          const screen = toScreen(coord[1], coord[0]);
          if (!screen) {
            ok = false;
            break;
          }
          screenRing.push(screen);
          minX = Math.min(minX, screen.x);
          minY = Math.min(minY, screen.y);
          maxX = Math.max(maxX, screen.x);
          maxY = Math.max(maxY, screen.y);
        }
        if (!ok || screenRing.length < 3) continue;

        // 1) Exact screen-space polygon hit (matches what user sees under CSS scale)
        if (pointInRing(clientX, clientY, screenRing)) {
          return panel;
        }

        // Only fall back after checking every exact hit. Nearby panels often
        // occupy the same touch target at high zoom.
        if (touch) {
          const dx = Math.max(minX - clientX, clientX - maxX, 0);
          const dy = Math.max(minY - clientY, clientY - maxY, 0);
          const distance = Math.hypot(dx, dy);
          if (distance <= 12 && (!nearEdge || distance < nearEdge.distance)) nearEdge = { panel, distance };
        }
      }

      const latLng = layoutPixelToLatLng(layout.x, layout.y);
      return (latLng ? findPanelAtLatLng(latLng) : null) ?? nearEdge?.panel ?? null;
    },
    [clientToLatLngOptical, clientToLayoutPixel, findPanelAtLatLng, latLngToLayoutPoint, layoutPixelToLatLng]
  );

  const clearOpticalWindowListeners = useCallback(() => {
    const listeners = opticalWindowListenersRef.current;
    if (!listeners) return;
    const hit = opticalHitElRef.current;
    /** Prefer overlay (iPad setPointerCapture); also clear window fallback. */
    hit?.removeEventListener("pointermove", listeners.move);
    hit?.removeEventListener("pointerup", listeners.up);
    hit?.removeEventListener("pointercancel", listeners.up);
    window.removeEventListener("pointermove", listeners.move);
    window.removeEventListener("pointerup", listeners.up);
    window.removeEventListener("pointercancel", listeners.up);
    opticalWindowListenersRef.current = null;
  }, []);

  const applyOpticalDragDelta = useCallback((
    panelDrag: {
      primaryId: string;
      footprints: Record<string, PlacedPanel["footprint_geojson"]>;
      ids: string[];
    },
    dLng: number,
    dLat: number
  ) => {
      const pathFromFootprint = (footprint: PlacedPanel["footprint_geojson"]) =>
        footprint.coordinates[0].slice(0, -1).map(([lng, lat]) => ({ lat, lng }));
      placedPanelsRef.current.forEach((item, index) => {
        const base = panelDrag.footprints[item.id];
        if (!base) return;
        const poly = panelPolygonsRef.current[index];
        if (!poly) return;
        poly.setPaths(pathFromFootprint(translateFootprint(base, dLng, dLat)));
      });
  }, []);

  const handleOpticalPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (mapExtraScaleRef.current <= 1 || event.button !== 0) return;
      /**
       * One-finger owns select/pan/drag. Clear stale pinch-hijack lock (iPad often
       * leaves this true after gestureend, which blocked all taps/pans).
       */
      if (event.isPrimary) {
        pinchZoomActiveRef.current = false;
      } else {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* older WebKit */
      }

      if (mobileViewOnlyRef.current) {
        // View-only: allow select / deselect for inspect, never drag or place.
        const hit = findPanelAtClient(event.clientX, event.clientY, event.pointerType === "touch");
        if (hit) {
          setSelectedPanelIds([hit.id]);
        } else if (selectedPanelIdsRef.current.length > 0) {
          setSelectedPanelIds([]);
        }
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }

      const layout = clientToLayoutPixel(event.clientX, event.clientY);
      if (!layout) {
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          /* ignore */
        }
        return;
      }

      const tool = studioToolRef.current;
      let panelDrag: {
        primaryId: string;
        footprints: Record<string, PlacedPanel["footprint_geojson"]>;
        ids: string[];
      } | null = null;
      let clearOnUp = false;
      let mapPan = false;
      let panelHit = false;

      const placingPoint = !!addObstructionRef.current || placingLabelRef.current ||
        tool === "place_panel" || mapRef.current?.get("sol52DrawingRoof") === true;
      let roofCorner: { section: number; vertex: number } | null = null;
      if (!placingPoint && !roofLockedRef.current) {
        const section = activeRoofIndexRef.current;
        const path = roofPolygonsRef.current[section]?.getPath();
        let nearest = event.pointerType === "touch" ? 20 : 10;
        path?.forEach((position, vertex) => {
          const projected = latLngToLayoutPoint(position.lat(), position.lng());
          if (!projected) return;
          const distance = Math.hypot(projected.x - layout.x, projected.y - layout.y) * layout.scale;
          if (distance > nearest) return;
          nearest = distance;
          roofCorner = { section, vertex };
        });
      }

      if (!placingPoint && !roofCorner && (tool === "select" || tool === "move_group" || tool == null)) {
        const hit = findPanelAtClient(event.clientX, event.clientY, event.pointerType === "touch");

        if (hit) {
          panelHit = true;
          const selected = selectedPanelIdsRef.current;
          const ids =
            selected.includes(hit.id) && selected.length > 0
              ? selected.filter((id) => {
                  const panel = placedPanelsRef.current.find((p) => p.id === id);
                  return panel && !panel.is_locked;
                })
              : [hit.id];
          // Always apply selection on down so magnify clicks feel instant.
          if (event.shiftKey) {
            setSelectedPanelIds((current) =>
              current.includes(hit.id)
                ? current.filter((id) => id !== hit.id)
                : [...current, hit.id]
            );
          } else if (hit.is_locked) {
            setSelectedPanelIds([hit.id]);
          } else {
            setSelectedPanelIds(ids);
          }
          if (!hit.is_locked && !event.shiftKey && ids.length > 0) {
            const footprints: Record<string, PlacedPanel["footprint_geojson"]> = {};
            for (const item of placedPanelsRef.current) {
              if (ids.includes(item.id)) {
                footprints[item.id] = structuredClone(item.footprint_geojson);
              }
            }
            panelDrag = { primaryId: hit.id, footprints, ids };
            panelCellLinesRef.current.forEach((line) => line.setMap(null));
            panelCellLinesRef.current = [];
            draggingPanelIdRef.current = hit.id;
          }
        } else {
          /** Empty map under optical magnify — one-finger pan (Maps gestures are locked). */
          mapPan = true;
          if (selectedPanelIdsRef.current.length > 0) {
            clearOnUp = true;
          }
        }
      }

      opticalPointerRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        startLayoutX: layout.x,
        startLayoutY: layout.y,
        moved: false,
        mapPan,
        roofCorner,
        panelDrag,
        clearOnUp,
      };

      clearOpticalWindowListeners();
      const onMove = (moveEvent: PointerEvent) => {
        const drag = opticalPointerRef.current;
        if (!drag || drag.pointerId !== moveEvent.pointerId) return;
        if (Math.hypot(moveEvent.clientX - drag.startX, moveEvent.clientY - drag.startY) > 5) {
          drag.moved = true;
          drag.clearOnUp = false;
        }

        if (drag.mapPan && drag.moved && !drag.panelDrag) {
          const map = mapRef.current;
          if (!map) return;
          const scale = Math.max(1, mapExtraScaleRef.current);
          const dx = moveEvent.clientX - drag.lastX;
          const dy = moveEvent.clientY - drag.lastY;
          drag.lastX = moveEvent.clientX;
          drag.lastY = moveEvent.clientY;
          // Screen drag → pan map content with finger (layout px = screen / CSS scale).
          map.panBy(-dx / scale, -dy / scale);
          return;
        }

        if (drag.roofCorner && drag.moved) {
          const { vertex } = drag.roofCorner;
          const position = clientToLatLngOptical(moveEvent.clientX, moveEvent.clientY);
          if (position) roofEditMarkersRef.current[vertex]?.setPosition(position);
          return;
        }
        if (!drag.panelDrag || !drag.moved) return;
        const cur = clientToLayoutPixel(moveEvent.clientX, moveEvent.clientY);
        if (!cur) return;
        const delta = layoutDeltaToLatLngDelta(
          drag.startLayoutX,
          drag.startLayoutY,
          cur.x - drag.startLayoutX,
          cur.y - drag.startLayoutY
        );
        if (!delta) return;
        applyOpticalDragDelta(drag.panelDrag, delta.dLng, delta.dLat);
      };

      const onUp = (upEvent: PointerEvent) => {
        const drag = opticalPointerRef.current;
        if (!drag || drag.pointerId !== upEvent.pointerId) return;
        opticalPointerRef.current = null;
        clearOpticalWindowListeners();
        draggingPanelIdRef.current = null;
        try {
          opticalHitElRef.current?.releasePointerCapture(upEvent.pointerId);
        } catch {
          /* ignore */
        }

        const panelDrag = drag.panelDrag;
        const action = opticalReleaseAction({
          cancelled: upEvent.type === "pointercancel",
          placingPoint,
          moved: drag.moved,
          panelHit,
          roofCorner: !!drag.roofCorner,
          clearOnUp: drag.clearOnUp,
        });
        if (upEvent.type === "pointercancel") {
          if (panelDrag) setPlacedPanels((current) => [...current]);
          if (drag.roofCorner) refreshRoofEditMarkersRef.current();
          return;
        }
        if (drag.roofCorner) {
          if (action === "move_corner") {
            const position = clientToLatLngOptical(upEvent.clientX, upEvent.clientY);
            const { section, vertex } = drag.roofCorner;
            const path = roofPolygonsRef.current[section]?.getPath();
            if (position && path && vertex < path.getLength()) {
              path.setAt(vertex, position);
            }
            refreshRoofEditMarkersRef.current();
          }
          return;
        }
        if (panelDrag && drag.moved) {
          const cur = clientToLayoutPixel(upEvent.clientX, upEvent.clientY);
          const delta = cur
            ? layoutDeltaToLatLngDelta(
                drag.startLayoutX,
                drag.startLayoutY,
                cur.x - drag.startLayoutX,
                cur.y - drag.startLayoutY
              )
            : null;
          const primaryOriginal = placedPanelsRef.current.find((item) => item.id === panelDrag.primaryId);
          const basePrimary = panelDrag.footprints[panelDrag.primaryId];
          if (delta && primaryOriginal && basePrimary) {
            let dLng = delta.dLng;
            let dLat = delta.dLat;
            const movedFootprint = translateFootprint(basePrimary, dLng, dLat);
            if (snapEnabledRef.current) {
              const anchors = placedPanelsRef.current.filter(
                (item) => !panelDrag.ids.includes(item.id)
              );
              const snapped = snapPanelMove({
                moved: primaryOriginal,
                movedFootprint,
                anchors,
                panelSpec: panelSpecRef.current,
                orientation: panelOrientationRef.current,
                panelGapMm: 20,
              });
              dLng = snapped.dLng;
              dLat = snapped.dLat;
            }
            const before = placedPanelsRef.current;
            const moved = before.filter((panel) => panelDrag.ids.includes(panel.id) && !panel.is_locked).map((panel) => ({
              ...panel,
              footprint_geojson: translateFootprint(panelDrag.footprints[panel.id] ?? panel.footprint_geojson, dLng, dLat),
              is_manually_placed: true,
            }));
            const movedIds = new Set(moved.map((panel) => panel.id));
            const placed = placementRef.current?.(moved, before.filter((panel) => !movedIds.has(panel.id)));
            if (placed) {
              pushPanelHistory(before);
              const updates = new Map(placed.map((panel) => [panel.id, panel]));
              setPlacedPanels(before.map((panel) => updates.get(panel.id) ?? panel));
              setPanelDirty(true);
            } else {
              setPlacedPanels([...before]);
            }
          } else {
            setPlacedPanels((current) => current.map((panel) => ({ ...panel })));
          }
          return;
        }

        if (drag.mapPan && drag.moved) {
          return;
        }

        // The magnify overlay replaces Google Maps' click event. Route every
        // placement and drawing tool through the same map click handler.
        if (action === "place" || action === "map_click") {
          const latLng = clientToLatLngOptical(upEvent.clientX, upEvent.clientY);
          if (latLng) {
            if (!placingPoint && !roofLockedRef.current && currentRoofRef.current) {
              const hit = point([latLng.lng(), latLng.lat()]);
              const section = roofGeometryToPolygons(currentRoofRef.current)
                .findIndex((roof) => booleanPointInPolygon(hit, polygon(roof.coordinates)));
              if (section >= 0) selectRoofSection(section);
            }
            studioClickRef.current?.(latLng);
          }
        } else if (action === "clear_selection") {
          setSelectedPanelIds([]);
        }
      };

      opticalWindowListenersRef.current = { move: onMove, up: onUp };
      const hitEl = event.currentTarget;
      opticalHitElRef.current = hitEl;
      /** Overlay listeners + capture — required for iPad touch move/up. */
      hitEl.addEventListener("pointermove", onMove);
      hitEl.addEventListener("pointerup", onUp);
      hitEl.addEventListener("pointercancel", onUp);
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [
      applyOpticalDragDelta,
      clearOpticalWindowListeners,
      clientToLatLngOptical,
      clientToLayoutPixel,
      findPanelAtClient,
      latLngToLayoutPoint,
      layoutDeltaToLatLngDelta,
      pushPanelHistory,
      selectRoofSection,
    ]
  );

  useEffect(() => () => clearOpticalWindowListeners(), [clearOpticalWindowListeners]);

  const resetMapNorth = useCallback(() => {
    mapRef.current?.setHeading(0);
    mapRef.current?.setTilt(0);
    setMapHeading(0);
  }, []);

  const toggleSelectedPanelLock = useCallback(() => {
    const ids = selectedPanelIdsRef.current;
    if (ids.length === 0) return;
    setPlacedPanels((current) =>
      current.map((panel) =>
        ids.includes(panel.id) ? { ...panel, is_locked: !panel.is_locked } : panel
      )
    );
    setPanelDirty(true);
  }, []);

  const editKey = useMemo(() => JSON.stringify({
    roof: state.roof, obstacles: state.obstructions, panels: placedPanels, panelSpec, inverterId,
    panelTiltDeg, panelOrientation, panelSetbackFt, panelWalkwayFt, obstructionClearanceFt,
    mapLabels, siteLoads, mountingType, plantRoofHeightFt, roofType, center,
  }), [state.roof, state.obstructions, placedPanels, panelSpec, inverterId, panelTiltDeg, panelOrientation,
    panelSetbackFt, panelWalkwayFt, obstructionClearanceFt, mapLabels, siteLoads, mountingType,
    plantRoofHeightFt, roofType, center]);
  const latestEditKey = useRef(editKey);
  useEffect(() => { latestEditKey.current = editKey; }, [editKey]);

  const saveLayout = useCallback(async (automatic = false) => {
    if (saveInFlight.current) return;
    if (mobileViewOnlyRef.current) {
      toast.error("View only on phone", "Edit and save this design on a tablet or computer.");
      return;
    }
    if (!state.roof || !state.metrics) {
      toast.error("Draw roof first", "Complete the roof polygon before saving.");
      return;
    }
    saveInFlight.current = true;
    setSaveError("");
    setSaving(true);
    try {
      let mapSnapshotPath: string | null = null;
      if (!automatic) try {
        const panelPoints = placedPanels
          .map((panel) => {
            const c = footprintCentroid(panel.footprint_geojson);
            return c ? { lat: c.lat, lng: c.lng } : null;
          })
          .filter((point): point is { lat: number; lng: number } => point != null);
        const snapResponse = await fetch(
          `/api/projects/${projectId}/site-layout/snapshot`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              center_lat: center[1],
              center_lng: center[0],
              zoom: mapRef.current?.getZoom() ?? 19,
              roof_geojson: state.roof,
              panels: panelPoints,
            }),
          }
        );
        const snapJson = (await snapResponse.json()) as ApiEnvelope<{
          path: string;
          url: string | null;
        }>;
        if (snapJson.ok && snapJson.data?.path) {
          mapSnapshotPath = snapJson.data.path;
        }
      } catch {
        // Snapshot is best-effort — layout save must still succeed.
      }

      {
        const panelCount = placedPanels.length;
        const dcCapacityKw = (panelCount * panelSpec.wattage) / 1_000;
        const panelResponse = await fetch(`/api/projects/${projectId}/panel-layout`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expected_site_layout_id: currentLayout?.id ?? null,
            site: {
              center_lat: center[1],
              center_lng: center[0],
              roof_geojson: state.roof,
              roof_azimuth_deg: state.metrics.azimuthDeg,
              obstructions_geojson: state.obstructions,
              roof_area_sqft: state.metrics.areaSqft,
              map_snapshot_path: mapSnapshotPath,
            },
            expected_panel_layout_id: currentPanelLayout?.id ?? null,
            inverter_catalog_id: inverterId || null,
            map_labels: mapLabels,
            site_loads: siteLoads,
            panel_spec: panelSpec,
            orientation: panelOrientation,
            tilt_deg: panelTiltDeg,
            mounting_type: mountingType,
            setback_ft: panelSetbackFt,
            obstruction_clearance_ft: obstructionClearanceFt,
            walkway_ft: panelWalkwayFt,
            panel_gap_mm: 20,
            panels_geojson: placedPanels,
            panel_count: panelCount,
            dc_capacity_kw: dcCapacityKw,
            remaining_area_sqft: panelMetrics.remainingAreaSqft,
            coverage_pct: panelMetrics.coveragePct,
          }),
        });
        const panelJson = (await panelResponse.json()) as ApiEnvelope<ProjectPanelLayout> & { site?: ProjectSiteLayout };
        if (!panelJson.ok || !panelJson.data || !panelJson.site) {
          throw new Error(panelJson.error || "Panel layout could not be saved.");
        }
        setCurrentLayout(panelJson.site);
        setCurrentPanelLayout(panelJson.data);

        // Phase 5 — push panel layout into Hub project_designs (BOM source of truth).
        try {
          const savedEngineering = panelJson.data.engineering_snapshot;
          const structureType =
            mountingType === "flush" || mountingType === "elevated" || mountingType === "ground_mount"
              ? mountingType
              : "other";
          const moduleLabel = `${panelSpec.manufacturer} ${panelSpec.model}`.trim();
          await fetch(`/api/projects/${projectId}/designs`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              version_label: `Design Studio · Panels V${panelJson.data.version_number}`,
              revision_notes: `Synced from 2D Design Studio roof V${panelJson.site.version_number}.`,
              system_kw: Math.round(dcCapacityKw * 100) / 100,
              panel_count: panelCount,
              panel_watt: panelSpec.wattage,
              panel_model: moduleLabel.slice(0, 200) || null,
              inverter_kw: savedEngineering?.inverter.ratedAcKw ?? null,
              structure_type: structureType,
              string_count: savedEngineering?.stringCount ?? null,
              modules_per_string: savedEngineering?.stringSizes[0] ?? null,
              annual_yield_kwh: yieldEstimate?.annualKwh ?? null,
            }),
          });
        } catch {
          // Design sync is best-effort — layout/panel save already succeeded.
        }

        try {
          const surveyMethod = survey ? "PATCH" : "POST";
          const shadowFields =
            placedPanels.length > 0 && shadowScope === "all"
              ? buildSurveyShadowFields({
                  panels: placedPanels,
                  obstructions: state.obstructions,
                  latitudeDeg: center[1],
                  longitudeDeg: center[0],
                  plantRoofHeightAglFt: plantRoofHeightFt,
                })
              : null;
          const surveyResponse = await fetch(`/api/projects/${projectId}/survey`, {
            method: surveyMethod,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              gps_lat: center[1],
              gps_lng: center[0],
              roof_area_sqft: state.metrics.areaSqft,
              roof_type: roofType || null,
              roof_height_ft: plantRoofHeightFt,
              ...(shadowFields
                ? {
                    shadow_free_sqft: shadowFields.shadow_free_sqft,
                    shadow_analysis_note: shadowFields.shadow_analysis_note,
                  }
                : {}),
            }),
          });
          if (surveyResponse.ok && !survey) {
            const surveyJson = (await surveyResponse.json()) as ApiEnvelope<SurveySummary>;
            if (surveyJson.data) setSurvey(surveyJson.data);
          }

        } catch {
          // The saved design is already committed. Survey metadata can be updated separately.
        }
        if (!automatic) toast.success(
          "Design saved",
          `Roof V${panelJson.site.version_number} · Panels V${panelJson.data.version_number} · ${panelCount} modules`
        );
      }

      if (editKey === latestEditKey.current) {
        dispatch({ type: "MARK_SAVED" });
        setPanelDirty(false);
        await clearSiteLayoutDraft(projectId);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save layout.";
      setSaveError(message);
      if (!automatic) toast.error("Save failed", message);
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }, [
    center,
    currentLayout?.id,
    currentPanelLayout?.id,
    editKey,
    inverterId,
    mapLabels,
    siteLoads,
    mountingType,
    obstructionClearanceFt,
    panelMetrics.coveragePct,
    panelMetrics.remainingAreaSqft,
    panelOrientation,
    panelSetbackFt,
    panelSpec,
    panelTiltDeg,
    panelWalkwayFt,
    placedPanels,
    plantRoofHeightFt,
    projectId,
    roofType,
    state.metrics,
    state.obstructions,
    state.roof,
    survey,
    shadowScope,
    toast,
    yieldEstimate?.annualKwh,
  ]);

  useEffect(() => {
    if (!autoSave || loading || mobileViewOnly || saving || drawingRoof || placingLabel ||
        !currentPanelLayout?.id || !state.roof || (!state.dirty && !panelDirty) ||
        editKey === attemptedEdit.current) return;
    const timer = window.setTimeout(() => {
      if (!navigator.onLine) {
        setSaveError("Offline. Changes stay on this device until saved.");
        return;
      }
      attemptedEdit.current = editKey;
      void saveLayout(true);
    }, 1800);
    const retry = () => { if (navigator.onLine) void saveLayout(true); };
    window.addEventListener("online", retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
    };
  }, [autoSave, loading, mobileViewOnly, saving, drawingRoof, placingLabel, currentPanelLayout?.id,
    state.roof, state.dirty, panelDirty, editKey, saveLayout]);

  if (loading) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center text-sm text-slate-500">
        Loading Design Studio…
      </div>
    );
  }

  const customerId = project?.lead_id ?? project?.design_customer_id;
  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-slate-100 dark:bg-slate-950">
      {customerId && currentPanelLayout?.engineering_snapshot && currentPanelLayout.engineering_snapshot.status !== "invalid" && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-background px-4 py-2 text-xs">
          <span>Saved design · Rev {currentPanelLayout.version_number}</span>
          <Link className="font-semibold underline" href={"/proposal?leadId=" + encodeURIComponent(customerId) + "&designProjectId=" + encodeURIComponent(projectId)}>Open linked proposal</Link>
        </div>
      )}
      {!mobileViewOnly && currentPanelLayout && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-background px-4 py-1.5 text-xs">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={autoSave} onChange={(event) => {
              attemptedEdit.current = ""; setAutoSave(event.target.checked);
            }} />
            Sync edits automatically
          </label>
          <span role="status" className={saveError ? "text-red-700 dark:text-red-300" : "text-slate-500"}>
            {saving ? "Saving…" : saveError || (state.dirty || panelDirty ? "Changes on this device" : "Saved · Rev " + currentPanelLayout.version_number)}
          </span>
        </div>
      )}
      <header className="z-40 shrink-0 border-b border-slate-200 bg-white/95 px-3 py-1.5 backdrop-blur dark:border-white/10 dark:bg-slate-950/95 sm:px-4">
        {!surveyConflictDismissed &&
        survey?.roof_area_sqft != null &&
        survey.roof_area_sqft > 50 &&
        state.metrics != null &&
        state.metrics.areaSqft > 50 &&
        Math.abs(survey.roof_area_sqft - state.metrics.areaSqft) /
          Math.max(survey.roof_area_sqft, state.metrics.areaSqft) >
          0.2 ? (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-50">
            <p className="min-w-0 font-semibold">
              Survey roof ~{Math.round(survey.roof_area_sqft)} sqft vs studio ~
              {Math.round(state.metrics.areaSqft)} sqft — keep studio polygon, or re-trace from
              survey notes.
            </p>
            <button
              type="button"
              className="shrink-0 font-bold text-amber-800 underline dark:text-amber-200"
              onClick={() => setSurveyConflictDismissed(true)}
            >
              Dismiss
            </button>
          </div>
        ) : null}
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <Button variant="outline" size="sm" asChild>
              <Link
                href={
                  customerId && project?.dashboard_visible === false
                    ? `/customers/${encodeURIComponent(customerId)}`
                    : `/projects/${encodeURIComponent(projectId)}?tab=design`
                }
              >
                <ArrowLeft className="mr-1 h-4 w-4" />
                {customerId && project?.dashboard_visible === false
                  ? "Customer"
                  : "Project"}
              </Link>
            </Button>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                2D Design Studio · {project?.official_name || project?.lead_name || "Project"}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                Phase 2 Panels · {currentLayout ? `Roof V${currentLayout.version_number}` : "New roof"}
                {currentPanelLayout ? ` · Panels V${currentPanelLayout.version_number}` : ""}
                {state.dirty || panelDirty ? " · Unsaved changes" : ""}
              </p>
              {layoutVersions.length > 1 && !mobileViewOnly ? (
                <label className="mt-1 flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  Restore roof
                  <select
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] dark:border-white/10 dark:bg-slate-950"
                    disabled={restoringVersion}
                    value={currentLayout?.id ?? ""}
                    onChange={(event) => {
                      const layoutId = event.target.value;
                      if (!layoutId || layoutId === currentLayout?.id) return;
                      void (async () => {
                        setRestoringVersion(true);
                        try {
                          const res = await fetch(
                            `/api/projects/${encodeURIComponent(projectId)}/site-layout/versions/restore`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ layoutId }),
                            }
                          );
                          const json = (await res.json()) as { ok?: boolean; error?: string };
                          if (!json.ok) throw new Error(json.error || "Restore failed");
                          toast.success("Roof version restored", "Reloading Design Studio…");
                          window.location.reload();
                        } catch (error) {
                          toast.error(
                            "Restore failed",
                            error instanceof Error ? error.message : "Could not restore version."
                          );
                        } finally {
                          setRestoringVersion(false);
                        }
                      })();
                    }}
                  >
                    {layoutVersions.map((v) => (
                      <option key={v.id} value={v.id}>
                        V{v.version_number}
                        {v.is_current ? " · current" : ""}
                        {typeof v.roof_area_sqft === "number"
                          ? ` · ${Math.round(v.roof_area_sqft)} sqft`
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold sm:flex dark:border-white/10 dark:bg-white/[0.04]">
              <span className="text-slate-500">
                {packMode === "target_kw" ? `Target ${targetKw} kW` : "Fill max"}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-slate-700 dark:text-slate-200">
                Max {maxCapacity.maxDcCapacityKw > 0 ? `${maxCapacity.maxDcCapacityKw.toFixed(1)} kW` : "—"}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-blue-700 dark:text-blue-300">
                Placed{" "}
                {placedPanels.length
                  ? `${((placedPanels.length * panelSpec.wattage) / 1000).toFixed(2)} kW`
                  : "—"}
              </span>
            </div>
            {mobileViewOnly ? (
              <span className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] font-bold text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
                Phone · view only · shadow check OK
              </span>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!state.roof}
                  onClick={() => setDesignPackOpen(true)}
                >
                  <Printer className="mr-1.5 h-4 w-4" />
                  Design pack
                </Button>
                <Button
                  onClick={() => void saveLayout()}
                  disabled={saving || !state.roof || drawingRoof}
                >
                  <Save className="mr-1.5 h-4 w-4" />
                  {saving ? "Saving…" : "Save version"}
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <DesignStudioModeBar
        mode={inspectorMode}
        onChange={(mode) => {
          setInspectorMode(mode);
          if (mode === "labels") {
            setPlacingLabel(false);
            placingLabelRef.current = false;
          } else if (placingLabel) {
            setPlacingLabel(false);
            placingLabelRef.current = false;
          }
        }}
        mobileViewOnly={mobileViewOnly}
      />

      <div className="grid min-h-0 w-full flex-1 grid-cols-[52px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] overflow-hidden bg-slate-200/40 dark:bg-slate-950 lg:grid-cols-[52px_minmax(0,1fr)_340px] lg:grid-rows-[minmax(0,1fr)_auto]">

        <aside className="row-span-2 flex min-h-0 flex-col overflow-hidden border-r border-slate-800 bg-slate-900 text-slate-100 lg:row-span-2">
          <div className="flex flex-1 flex-col items-center gap-0.5 overflow-y-auto overscroll-contain py-2">
            {!mobileViewOnly ? (
              <>
            <button
              type="button"
              title="Select / move (V) · click panel to select · empty map to deselect · Shift+click multi"
              onClick={() => setActiveStudioTool("select")}
              className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                studioTool === "select" && !pendingObstruction && !drawingRoof
                  ? "bg-blue-600 text-white"
                  : "text-slate-300 hover:bg-white/10"
              }`}
            >
              <MousePointer2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Move group · starts with all unlocked; click a panel to select one · empty map deselects"
              disabled={drawingRoof || placedPanels.length === 0}
              onClick={() => setActiveStudioTool("move_group")}
              className={`flex h-10 w-10 items-center justify-center rounded-lg disabled:opacity-40 ${
                studioTool === "move_group" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10"
              }`}
            >
              <SquareStack className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={state.roof ? "Place panel" : "Draw a roof first to place panels"}
              disabled={!state.roof || drawingRoof}
              onClick={() => setActiveStudioTool("place_panel")}
              className={`flex h-10 w-10 items-center justify-center rounded-lg disabled:opacity-40 ${
                studioTool === "place_panel" ? "bg-blue-600 text-white" : "text-slate-300 hover:bg-white/10"
              }`}
            >
              <Square className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={
                snapEnabled
                  ? "Snap ON — panel grid align (click to turn off)"
                  : "Snap OFF — click to turn on"
              }
              onClick={toggleSnap}
              className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                snapEnabled ? "bg-emerald-600 text-white" : "text-slate-300 hover:bg-white/10"
              }`}
            >
              <Magnet className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={drawingRoof ? "Cancel roof draw" : "Draw / add roof section"}
              onClick={toggleRoofDrawing}
              className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                drawingRoof
                  ? "bg-rose-600 text-white"
                  : "text-slate-300 hover:bg-white/10"
              }`}
            >
              <TriangleRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={
                pendingObstruction === "water_tank"
                  ? "Cancel water tank place"
                  : "Water tank"
              }
              onClick={() => beginObstruction("water_tank")}
              className={`flex h-10 w-10 items-center justify-center rounded-lg text-[10px] font-extrabold ${
                pendingObstruction === "water_tank"
                  ? "bg-yellow-400 text-yellow-950"
                  : "text-yellow-300 hover:bg-white/10"
              }`}
            >
              WT
            </button>
            <button
              type="button"
              title="Layers"
              onClick={() => setInspectorMode("layers")}
              className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                inspectorMode === "layers"
                  ? "bg-teal-600 text-white"
                  : "text-slate-300 hover:bg-white/10"
              }`}
            >
              <Layers className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Map labels"
              onClick={() => {
                setInspectorMode("labels");
                setPlacingLabel(false);
                placingLabelRef.current = false;
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                inspectorMode === "labels" || placingLabel
                  ? "bg-violet-600 text-white"
                  : "text-slate-300 hover:bg-white/10"
              }`}
            >
              <Type className="h-4 w-4" />
            </button>
            <div className="my-1 h-px w-6 bg-white/15" />
              </>
            ) : (
              <p
                className="mb-1 max-w-[2.75rem] px-0.5 text-center text-[8px] font-bold leading-tight text-sky-300/90"
                title="Phone is view-only. Edit on tablet or computer."
              >
                View
              </p>
            )}
            <button type="button" title="Zoom in — past satellite limit = Design magnify (iPad: pinch)" onClick={() => zoomBy(1)} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10">
              <Plus className="h-4 w-4" />
            </button>
            <button type="button" title="Zoom out" onClick={() => zoomBy(-1)} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10">
              <Minus className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Find design — zoom back to roof / panels"
              onClick={focusOnDesign}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-emerald-300 hover:bg-white/10"
            >
              <Focus className="h-4 w-4" />
            </button>
            {!mobileViewOnly ? (
              <>
            <button
              type="button"
              title={`Rotate selected panels 5° west${panelRotationSummary?.deg != null ? ` · now ${panelRotationSummary.label}` : ""}`}
              disabled={
                !selectedPanelIds.some((id) => {
                  const panel = placedPanels.find((p) => p.id === id);
                  return panel && !panel.is_locked;
                })
              }
              onClick={() => rotatePlant(-5)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-sky-300 hover:bg-white/10 disabled:opacity-30"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <div
              className="flex min-h-8 min-w-[2.75rem] items-center justify-center rounded-md bg-sky-500/15 px-1 text-[10px] font-extrabold tabular-nums text-sky-200"
              title={
                panelRotationSummary?.detail ??
                "Panel yaw after west/east rotate. Select panels, then rotate."
              }
            >
              {panelRotationSummary?.label ?? "—"}
            </div>
            <button
              type="button"
              title={`Rotate selected panels 5° east${panelRotationSummary?.deg != null ? ` · now ${panelRotationSummary.label}` : ""}`}
              disabled={
                !selectedPanelIds.some((id) => {
                  const panel = placedPanels.find((p) => p.id === id);
                  return panel && !panel.is_locked;
                })
              }
              onClick={() => rotatePlant(5)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-sky-300 hover:bg-white/10 disabled:opacity-30"
            >
              <RotateCw className="h-4 w-4" />
            </button>
              </>
            ) : null}
            <button type="button" title={`Map: ${mapTypeId}`} onClick={cycleMapType} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10">
              <MapIcon className="h-4 w-4" />
            </button>
            <button type="button" title="Reset north" onClick={resetMapNorth} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10">
              <Compass className="h-4 w-4" style={{ transform: `rotate(${-mapHeading}deg)` }} />
            </button>
            {!mobileViewOnly ? (
              <>
            <div className="my-1 h-px w-6 bg-white/15" />
            <button type="button" title="Undo" disabled={!canUndo} onClick={undoStudio} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-30">
              <Undo2 className="h-4 w-4" />
            </button>
            <button type="button" title="Redo" disabled={!canRedo} onClick={redoStudio} className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-30">
              <Redo2 className="h-4 w-4" />
            </button>
              </>
            ) : null}
          </div>
        </aside>

        <section
          ref={setMapViewportEl}
          className="relative min-h-0 overflow-hidden overscroll-none border-slate-200 bg-slate-200 dark:border-white/10 dark:bg-slate-900 lg:h-full lg:border-0"
          style={{ touchAction: mapExtraScale > 1 ? "none" : "manipulation" }}
        >
          {googleMapsKey ? (
            <div
              ref={mapScaleWrapperRef}
              className="absolute inset-0 h-full w-full will-change-transform"
              style={
                mapExtraScale > 1
                  ? { transform: `scale(${mapExtraScale})`, transformOrigin: "center center" }
                  : undefined
              }
            >
              <div ref={setMapContainerEl} className="h-full w-full" />
            </div>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="max-w-md rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
                <Cloud className="mx-auto h-8 w-8 text-amber-700" />
                <p className="mt-2 text-sm font-extrabold text-amber-950">Google Maps API key required</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  Add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to .env.local and Vercel, enable Maps JavaScript
                  API + Geocoding API with billing, then restart / redeploy.
                </p>
              </div>
            </div>
          )}
          {mapExtraScale > 1 ? (
            <>
              {/* Outside CSS scale: remap + window pointer listeners for reliable drag */}
              <div
                ref={opticalHitElRef}
                className="absolute inset-0 z-[15] touch-none"
                style={{
                  touchAction: "none",
                  cursor:
                    pendingObstruction || drawingRoof || placingLabel || studioTool === "place_panel" ? "crosshair" : "grab",
                }}
                onPointerDown={handleOpticalPointerDown}
              />
              <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-900 shadow">
                Design magnify {mapExtraScale.toFixed(2)}× · drag to pan · tap/drag panels
              </div>
            </>
          ) : null}
          {/* Compass — left side, vertically centered */}
          {googleMapsKey && mapReady ? (
            <button
              type="button"
              title="Compass — click to reset north"
              aria-label="Reset map to north"
              onClick={resetMapNorth}
              className="absolute left-3 top-1/2 z-20 flex h-[4.5rem] w-[4.5rem] -translate-y-1/2 flex-col items-center justify-center rounded-full border border-white/80 bg-slate-950/80 text-white shadow-lg backdrop-blur-sm transition hover:bg-slate-950/95 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <span
                className="relative flex h-14 w-14 items-center justify-center"
                style={{ transform: `rotate(${-mapHeading}deg)` }}
              >
                <span
                  className="absolute left-1/2 top-0.5 h-5 w-0 -translate-x-1/2 border-x-[6px] border-b-[12px] border-x-transparent border-b-rose-500"
                  aria-hidden
                />
                <span
                  className="absolute bottom-0.5 left-1/2 h-5 w-0 -translate-x-1/2 border-x-[6px] border-t-[12px] border-x-transparent border-t-slate-300"
                  aria-hidden
                />
                <span className="absolute inset-0 rounded-full border border-white/30" aria-hidden />
                <span className="relative z-[1] text-xs font-extrabold tracking-wide text-rose-400">
                  N
                </span>
              </span>
            </button>
          ) : null}
          {!mapReady && googleMapsKey && !loadError ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-200/80 text-sm font-semibold text-slate-600 dark:bg-slate-900/80 dark:text-slate-300">
              Loading map…
            </div>
          ) : null}
          {loadError ? (
            <div className="absolute bottom-3 left-3 right-3 rounded-lg border border-amber-200 bg-amber-50/95 px-3 py-2 text-xs font-semibold text-amber-900">
              {loadError}
            </div>
          ) : null}
        </section>


        <aside className="col-span-2 flex min-h-0 flex-col overflow-hidden border-t border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900 lg:col-span-1 lg:border-l lg:border-t-0">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3">

          {mobileViewOnly ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-[11px] leading-relaxed text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-100">
              <p className="font-extrabold">Phone · view only</p>
              <p className="mt-1 text-[10px] opacity-90">
                Pan / zoom the map. Turn Shadow on and try time presets. Layout edit, place, and
                Save stay on tablet or computer.
              </p>
            </div>
          ) : null}

          {inspectorMode === "layers" ? (
            <DesignStudioLayersInspector
              roofSectionCount={roofSections.length}
              activeRoofIndex={activeRoofIndex}
              onSelectRoofSection={(index) => {
                selectRoofSection(index);
                setInspectorMode("roof");
              }}
              panels={placedPanels}
              selectedPanelIds={selectedPanelIds}
              onSelectAllPanels={() =>
                setSelectedPanelIds(placedPanels.filter((p) => !p.is_locked).map((p) => p.id))
              }
              onClearPanelSelection={() => setSelectedPanelIds([])}
              obstructions={state.obstructions}
              selectedObstructionId={state.selectedObstructionId}
              onSelectObstruction={(id) => {
                dispatch({ type: "SELECT_OBSTRUCTION", id });
                setInspectorMode("roof");
              }}
              showPanels={showPanelOverlays}
              showObstructions={showObstructionOverlays}
              showShadows={showShadowOverlays}
              onToggleShowPanels={() => setShowPanelOverlays((v) => !v)}
              onToggleShowObstructions={() => setShowObstructionOverlays((v) => !v)}
              onToggleShowShadows={() => setShowShadowOverlays((v) => !v)}
              mobileViewOnly={mobileViewOnly}
            />
          ) : null}

          {inspectorMode === "labels" ? (
            <DesignStudioLabelsInspector
              labels={mapLabels}
              placing={placingLabel}
              shape={featureShape}
              onShapeChange={(shape) => { featureShapeRef.current = shape; setFeatureShape(shape); setFeatureMeasurement(""); }}
              measurement={featureMeasurement}
              onMeasurementChange={setFeatureMeasurement}
              rectangle={featureRectangle}
              onRectangleChange={setFeatureRectangle}
              spacing={featureSpacing}
              onSpacingChange={setFeatureSpacing}
              vertexCount={featureVertices.length}
              onFinish={() => {
                const sized = featureShape === "area" && (featureRectangle.length !== "" || featureRectangle.width !== "");
                const vertices = sized ? buildMeasuredRectangle(featureVertices, featureRectangle) : featureVertices;
                if (!vertices) {
                  toast.error("Check rectangle", "Enter a positive length and width, and click a point on the width side.");
                  return;
                }
                const [lng, lat] = vertices[0] ?? [];
                const feature = siteFeatureSchema.safeParse({
                  id: crypto.randomUUID(), kind: featureShape, vertices,
                  lng, lat, text: labelDraftText.trim() || (featureShape === "area" ? "Site area" : "Site line"),
                  lightSpacingM: featureSpacing.trim() ? Number(featureSpacing) : undefined,
                  measuredMetres: featureShape === "line" && featureMeasurement.trim() ? Number(featureMeasurement) : undefined,
                  measuredSquareFeet: featureShape === "area" && !sized && featureMeasurement.trim() ? Number(featureMeasurement) : undefined,
                });
                if (!feature.success || mapLabels.length >= 500) {
                  toast.error("Feature could not be added", "Check points, storage limit and light spacing of 0.5 to 100 m.");
                  return;
                }
                setMapLabels((previous) => [...previous, feature.data]);
                setPanelDirty(true);
                setPlacingLabel(false);
                placingLabelRef.current = false;
                setFeatureVertices([]);
                setFeatureMeasurement("");
                setFeatureRectangle({ ...EMPTY_RECTANGLE_DIMENSIONS, unit: featureRectangle.unit });
                mapRef.current?.setOptions({ draggableCursor: null });
              }}
              draftText={labelDraftText}
              onDraftTextChange={setLabelDraftText}
              onTogglePlacing={() => {
                const next = !placingLabel;
                setFeatureVertices([]);
                setPlacingLabel(next);
                placingLabelRef.current = next;
                if (next) {
                  clearStudioTool();
                  setPendingObstruction(null);
                  mapRef.current?.setOptions({ draggableCursor: "crosshair" });
                } else {
                  mapRef.current?.setOptions({ draggableCursor: null });
                }
              }}
              onRemove={(id) => {
                setMapLabels((prev) => prev.filter((l) => l.id !== id));
                setSiteLoads((loads) => loads.filter((load) => load.sourceFeatureId !== id));
                setPanelDirty(true);
              }}
              mobileViewOnly={mobileViewOnly}
            />
          ) : null}

          {!mobileViewOnly && inspectorMode === "panels" ? (
          <>
          <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3 dark:border-blue-900/40 dark:bg-blue-950/30">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-blue-700 dark:text-blue-300">Plant capacity</p>
            <p className="mt-1 text-[10px] leading-relaxed text-blue-900/80 dark:text-blue-100/80">
              Project se target aata hai — yahan badha/ghata sakte ho. Max = roof minus obstructions.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setPackMode("target_kw")}
                className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                  packMode === "target_kw"
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-slate-950"
                }`}
              >
                Target kW
              </button>
              <button
                type="button"
                onClick={() => setPackMode("fill_max")}
                className={`rounded-lg border px-2 py-2 text-[11px] font-semibold ${
                  packMode === "fill_max"
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-slate-950"
                }`}
              >
                Fill max
              </button>
            </div>
            <label className="mt-2 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Target plant size (kW)
              <input
                type="number"
                min={0.5}
                max={500}
                step={0.1}
                value={targetKw}
                disabled={packMode !== "target_kw"}
                onChange={(event) => {
                  setTargetKw(Math.max(0.5, Number(event.target.value) || 0.5));
                  setPanelDirty(true);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs disabled:opacity-50 dark:border-white/10 dark:bg-slate-950"
              />
            </label>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              <div className="rounded-lg bg-white/90 p-1.5 dark:bg-slate-950/80">
                <p className="text-[9px] font-bold uppercase text-slate-400">Placed</p>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {placedPanels.length
                    ? ((placedPanels.length * panelSpec.wattage) / 1000).toFixed(2)
                    : "—"}
                </p>
              </div>
              <div className="rounded-lg bg-white/90 p-1.5 dark:bg-slate-950/80">
                <p className="text-[9px] font-bold uppercase text-slate-400">Target</p>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {packMode === "target_kw" ? targetKw.toFixed(2) : "—"}
                </p>
              </div>
              <div className="rounded-lg bg-white/90 p-1.5 dark:bg-slate-950/80">
                <p className="text-[9px] font-bold uppercase text-slate-400">Max</p>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {maxCapacity.maxDcCapacityKw > 0 ? maxCapacity.maxDcCapacityKw.toFixed(2) : "—"}
                </p>
              </div>
            </div>
            {packMode === "target_kw" &&
            maxCapacity.maxDcCapacityKw > 0 &&
            targetKw > maxCapacity.maxDcCapacityKw + 0.01 ? (
              <p className="mt-2 rounded-md bg-amber-100 px-2 py-1 text-[10px] font-semibold text-amber-900">
                Target ({targetKw} kW) roof max (~{maxCapacity.maxDcCapacityKw.toFixed(2)} kW) se zyada hai.
              </p>
            ) : null}
            <p className="mt-1 text-[10px] text-slate-500">
              Max ~{maxCapacity.maxPanelCount || 0} panels with current module / setback / keep-outs.
            </p>
          </div>
          </>
          ) : null}

          {!mobileViewOnly && inspectorMode === "locate" ? (
          <>
          <div>
            <p className="text-xs font-extrabold text-slate-900 dark:text-white">Site controls</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Search the site, zoom to the roof, then use the polygon tool on the map.
            </p>
          </div>
          <div className="flex gap-1.5">
            <input
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void searchLocation();
              }}
              placeholder="Address, city or PIN"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={searching || !googleMapsKey || !mapReady}
              onClick={() => void searchLocation()}
            >
              <Search className="h-4 w-4" />
            </Button>
          </div>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={locateMe}>
            <LocateFixed className="mr-2 h-4 w-4" /> Use current GPS
          </Button>

          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 dark:border-white/10 dark:bg-white/[0.03]">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
              Client GPS (office)
            </p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              Enter or paste coordinates to centre the red GPS marker in a close satellite view.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <input
                value={latInput}
                onChange={(e) => { setLatInput(e.target.value); setGpsPaste(""); }}
                placeholder="Lat 24.576"
                inputMode="decimal"
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-white/10 dark:bg-slate-950"
                aria-label="Latitude"
              />
              <input
                value={lngInput}
                onChange={(e) => { setLngInput(e.target.value); setGpsPaste(""); }}
                placeholder="Long 80.836"
                inputMode="decimal"
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-white/10 dark:bg-slate-950"
                aria-label="Longitude"
              />
            </div>
            <label className="mt-2 block text-xs font-semibold">
              Paste coordinates
              <textarea
                value={gpsPaste}
                onChange={(e) => setGpsPaste(e.target.value)}
                placeholder="24.576354, 80.836641"
                rows={2}
                className="mt-1 w-full resize-none rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-normal dark:border-white/10 dark:bg-slate-950"
              />
            </label>
            <p className="text-[10px] text-slate-500">Also accepts Lat 24.576354, Long 80.836641.</p>
            <div className="mt-1.5 flex gap-1.5">
              <Button type="button" size="sm" className="flex-1" onClick={goToLatLng}>
                <MapPin className="mr-1 h-3.5 w-3.5" /> Go to location
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={gpsBusy}
                onClick={() => photoInputRef.current?.click()}
                title="Upload GPS Map Camera photo"
              >
                <ImagePlus className="h-4 w-4" />
              </Button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,image/heic"
                className="hidden"
                onChange={(e) => void onGpsPhotoSelected(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>
          </>
          ) : null}

          {!mobileViewOnly && inspectorMode === "roof" ? (
          <>
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
            Roof type
            <select
              value={roofType}
              onChange={(event) => applyRoofTypeAdvice(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
            >
              {ROOF_TYPES.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          {roofType ? (
            <p className="mt-1 text-[10px] text-slate-500">
              {advisePackingForRoofType(roofType).note}
            </p>
          ) : null}

          <div className="border-t border-slate-100 pt-3 dark:border-white/10">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                Roof sections
              </p>
              <span className="text-[10px] font-bold text-slate-400">
                {roofSections.length}
              </span>
            </div>
            {roofSections.length > 0 && !drawingRoof ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {roofSections.map((_, index) => (
                  <button
                    key={index}
                    type="button"
                    onClick={() => selectRoofSection(index)}
                    className={`rounded-md border px-2 py-1 text-[10px] font-bold ${
                      activeRoofIndex === index
                        ? "border-teal-600 bg-teal-50 text-teal-800"
                        : "border-slate-200 text-slate-500"
                    }`}
                  >
                    Section {index + 1}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {drawingRoof ? (
                <>
                  <Button size="sm" onClick={finishRoofDrawing} disabled={drawingPointCount < 3}>
                    <TriangleRight className="mr-1 h-4 w-4" />
                    Finish ({drawingPointCount})
                  </Button>
                  <Button variant="outline" size="sm" onClick={cancelRoofDrawing}>
                    Cancel
                  </Button>
                </>
              ) : (
                <>
                  {state.roof ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => beginRoofDrawing("replace")}
                      >
                        <TriangleRight className="mr-1 h-4 w-4" />
                        Redraw selected
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => beginRoofDrawing("add")}
                      >
                        + Add section
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="col-span-2 text-red-600"
                        onClick={clearRoof}
                      >
                        <Trash2 className="mr-1 h-4 w-4" /> Delete selected section
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="col-span-2"
                      onClick={() => beginRoofDrawing("add")}
                    >
                      <TriangleRight className="mr-1 h-4 w-4" />
                      Draw first roof section
                    </Button>
                  )}
                </>
              )}
              <Button
                variant="outline"
                size="sm"
                className="col-span-2"
                onClick={toggleRoofLock}
                disabled={!state.roof || drawingRoof}
              >
                {roofLocked ? (
                  <><Lock className="mr-1 h-4 w-4" /> Unlock to edit corners</>
                ) : (
                  <><Unlock className="mr-1 h-4 w-4" /> Lock roof (under panels)</>
                )}
              </Button>
              <Button variant="outline" size="sm" disabled={!canUndo} onClick={undoStudio}>
                <Undo2 className="mr-1 h-4 w-4" /> Undo
              </Button>
              <Button variant="outline" size="sm" disabled={!canRedo} onClick={redoStudio}>
                <Redo2 className="mr-1 h-4 w-4" /> Redo
              </Button>
            </div>
            <div className="mt-2">
              <RectangleDimensionsFields value={roofRectangle} onChange={setRoofRectangle} />
            </div>
            {drawingRoof ? (
              <p className="mt-2 rounded-lg bg-rose-50 px-2 py-1.5 text-[10px] font-semibold text-rose-800">
                Click each corner — dashed line follows. Finish: click the first dot, double-click,
                right-click, or Enter. Right-click a dot removes it. Esc cancels. Ctrl+Z undoes roof or panel edits.
              </p>
            ) : state.roof ? (
              <p className="mt-2 text-[10px] font-semibold text-slate-500">
                {roofLocked
                  ? `Section ${activeRoofIndex + 1} locked under panels — Select / Group move panels freely.`
                  : `Editing section ${activeRoofIndex + 1} corners. Lock roof before moving panels.`}
              </p>
            ) : placedPanels.length > 0 ? (
              <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                No roof — {placedPanels.length} panel(s) still on map. Use Select / Group move, or draw a new roof.
              </p>
            ) : null}
          </div>

          <div className="border-t border-slate-100 pt-3 dark:border-white/10">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">Place obstruction</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {(Object.keys(OBSTRUCTION_LABELS) as ObstructionType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  disabled={drawingRoof}
                  onClick={() => beginObstruction(type)}
                  className={`rounded-lg border px-2 py-2 text-left text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                    pendingObstruction === type
                      ? "border-amber-500 bg-amber-50 text-amber-900"
                      : "border-slate-200 text-slate-600 dark:border-white/10 dark:text-slate-300"
                  }`}
                >
                  {OBSTRUCTION_LABELS[type]}
                </button>
              ))}
            </div>
            {pendingObstruction ? (
              <p className="mt-2 text-[11px] font-semibold text-amber-700">Click its spot on the map — inside or outside the roof.</p>
            ) : (
              <p className="mt-2 text-[10px] text-slate-500">Tip: drag any placed marker to fine-tune its position.</p>
            )}
          </div>
          </>
          ) : null}

          {!mobileViewOnly && inspectorMode === "panels" ? (
          <>
          <div className="border-t border-slate-100 pt-3 dark:border-white/10">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                Panel layout
              </p>
              <Grid2X2 className="h-3.5 w-3.5 text-slate-400" />
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              Built-in + org catalog (More → Panel catalog). Shared for all users — not browser-only.
            </p>
            <label className="mt-2 block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Brand
              <select
                value={panelSpec.manufacturer?.trim() || "Generic"}
                onChange={(event) => {
                  const brand = event.target.value;
                  const options = panelModulesForBrand(brand, moduleCatalog);
                  const next =
                    options.find((item) => item.wattage === panelSpec.wattage) ??
                    options[0] ??
                    DEFAULT_PANEL_MODULE;
                  setPanelSpec(next);
                  setPanelDirty(true);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
              >
                {panelModuleBrands(moduleCatalog).map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-2 block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Panel wattage & model
              <select
                value={panelSpec.catalog_id ?? panelSpec.model}
                onChange={(event) => {
                  const brand = panelSpec.manufacturer?.trim() || "Generic";
                  const next =
                    panelModulesForBrand(brand, moduleCatalog).find(
                      (item) => (item.catalog_id ?? item.model) === event.target.value
                    ) ??
                    moduleCatalog.find((item) => item.catalog_id === event.target.value) ??
                    DEFAULT_PANEL_MODULE;
                  setPanelSpec(next);
                  setPanelDirty(true);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
              >
                {panelModulesForBrand(panelSpec.manufacturer?.trim() || "Generic", moduleCatalog).map(
                  (item) => (
                    <option key={item.catalog_id ?? item.model} value={item.catalog_id ?? item.model}>
                      {item.wattage}W
                      {item.model !== `${item.wattage}W Mono` ? ` · ${item.model}` : ""}
                      {item.catalog_id?.startsWith("org-")
                        ? " · org"
                        : item.catalog_id?.startsWith("custom-")
                          ? " · local"
                          : ""}
                    </option>
                  )
                )}
              </select>
            </label>
            <p className="mt-1 text-[10px] text-slate-500">
              Frame {panelSpec.width_mm} × {panelSpec.height_mm} mm
            </p>
            <a
              href="/more#more-section-panel-catalog"
              className="mt-1.5 inline-block text-[11px] font-bold text-blue-700 hover:underline"
            >
              Manage catalog in More → Panel catalog
            </a>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "portrait" as const, label: "Portrait" },
                  { id: "landscape" as const, label: "Landscape" },
                  { id: "east_west" as const, label: "East-West" },
                ] as const
              ).map((opt) => {
                const eastWestBlocked =
                  opt.id === "east_west" && !advisePackingForRoofType(roofType).allowEastWest;
                return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={packing || eastWestBlocked}
                  title={eastWestBlocked ? "East-West not typical for this roof type" : undefined}
                  onClick={() => applyPanelOrientation(opt.id)}
                  className={`rounded-lg border px-2 py-2 text-[11px] font-semibold disabled:opacity-50 ${
                    panelOrientation === opt.id
                      ? "border-blue-600 bg-blue-50 text-blue-900"
                      : "border-slate-200 text-slate-600 dark:border-white/10"
                  }`}
                >
                  {opt.label}
                </button>
              );
              })}
            </div>
            {azimuthAdvice &&
            panelOrientation !== "east_west" &&
            panelOrientation !== azimuthAdvice.suggestedOrientation ? (
              <button
                type="button"
                className="mt-1.5 text-[11px] font-bold text-blue-700 hover:underline disabled:opacity-50"
                disabled={packing}
                onClick={() => applyPanelOrientation(azimuthAdvice.suggestedOrientation)}
              >
                Use suggested {azimuthAdvice.suggestedOrientation}
              </button>
            ) : null}
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-sky-200/80 bg-sky-50 px-2.5 py-2 dark:border-sky-500/30 dark:bg-sky-950/40">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-sky-700/80 dark:text-sky-300/80">
                  {panelRotationSummary?.scope === "selection" ? "Selected rotation" : "Plant rotation"}
                </p>
                <p className="text-sm font-extrabold tabular-nums text-sky-950 dark:text-sky-50">
                  {panelRotationSummary?.label ?? "—"}
                </p>
              </div>
              <p className="max-w-[10rem] text-right text-[10px] leading-snug text-sky-800/80 dark:text-sky-200/70">
                {panelRotationSummary?.detail ?? "Select panels, then use west / east rotate (±5°)."}
              </p>
            </div>
            <label className="mt-2 block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Mounting
              <select
                value={mountingType}
                onChange={(event) => {
                  const next = event.target.value as PanelMountingType;
                  setMountingType(next);
                  setPanelDirty(true);
                  if (placedPanels.length > 0 && state.roof) {
                    runAutoLayout({ mountingType: next, quiet: true });
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
              >
                <option value="flush">Flush (roof-parallel)</option>
                <option value="elevated">Elevated / MMS</option>
                <option value="ground_mount">Ground mount</option>
              </select>
            </label>
            <p className="mt-1 text-[10px] text-slate-500">
              Row pitch {rowPitchM.toFixed(2)} m
              {mountingType === "flush"
                ? " (module + gap)"
                : " (winter shade clearance from tilt + lat)"}
              . Elevated packing uses this spacing.
            </p>
            <label className="mt-2 block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Panel tilt (°)
              <input
                type="number"
                min={0}
                max={60}
                step={1}
                value={panelTiltDeg}
                onChange={(event) => {
                  const next = Math.max(0, Math.min(60, Math.round(Number(event.target.value) || 0)));
                  setPanelTiltDeg(next);
                  setTiltManual(true);
                  setPanelDirty(true);
                }}
                onBlur={() => {
                  if (placedPanels.length > 0 && state.roof) {
                    runAutoLayout({ tiltDeg: panelTiltDeg, quiet: true });
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
              />
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {([10, 15, 20] as const).map((deg) => (
                <button
                  key={deg}
                  type="button"
                  disabled={packing}
                  onClick={() => applyPanelTilt(deg)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold tabular-nums disabled:opacity-50 ${
                    panelTiltDeg === deg
                      ? "border-teal-600 bg-teal-50 text-teal-900"
                      : "border-slate-200 text-slate-600 dark:border-white/10"
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>
            {(() => {
              const suggested = recommendedTiltFromLatitude(center[1]);
              const latLabel = center[1].toFixed(1);
              return (
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-[10px] text-slate-500">
                    Suggested {suggested}° from site ({latLabel}°N) — lat − 5°, clamped 10–30°.
                    {tiltManual ? " Manual override on." : ""}
                  </p>
                  {tiltManual && panelTiltDeg !== suggested ? (
                    <button
                      type="button"
                      className="text-[11px] font-bold text-blue-700 hover:underline"
                      onClick={() => applyPanelTilt(suggested)}
                    >
                      Use suggested
                    </button>
                  ) : null}
                </div>
              );
            })()}
            <label className="mt-2 block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Safety profile
              <select
                value={safetyProfileId}
                onChange={(event) =>
                  applySafetyProfile(event.target.value as SafetyProfileId)
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
              >
                {(Object.keys(WALKWAY_SAFETY_PROFILES) as Array<
                  keyof typeof WALKWAY_SAFETY_PROFILES
                >).map((id) => (
                  <option key={id} value={id}>
                    {WALKWAY_SAFETY_PROFILES[id].label}
                  </option>
                ))}
                <option value="custom">Custom</option>
              </select>
            </label>
            <p className="mt-1 text-[10px] text-slate-500">
              Edge {panelSetbackFt} ft · walkway {panelWalkwayFt} ft · obstruction clearance{" "}
              {obstructionClearanceFt} ft
              {safetyProfileId !== "custom"
                ? ` · fire ${resolveSafetyProfile(safetyProfileId).fireSetbackFt} ft`
                : ""}
            </p>
            <label className="mt-2 block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Edge setback (ft)
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                value={panelSetbackFt}
                onChange={(event) => {
                  setSafetyProfileId("custom");
                  setPanelSetbackFt(Math.max(0, Number(event.target.value) || 0));
                  setPanelDirty(true);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
              />
            </label>
            <label className="mt-2 block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              Walkway (ft)
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                value={panelWalkwayFt}
                onChange={(event) => {
                  setSafetyProfileId("custom");
                  setPanelWalkwayFt(Math.max(0, Number(event.target.value) || 0));
                  setPanelDirty(true);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
              />
            </label>
            <p className="mt-1 text-[10px] text-slate-500">
              Roof edge se itna gap. 0–1.5 ft typical. Zyada setback = kam panels.
            </p>
            <Button
              className="mt-2 w-full"
              size="sm"
              disabled={!state.roof || drawingRoof || packing}
              onClick={() => runAutoLayout()}
            >
              {packing
                ? "Placing panels…"
                : packMode === "target_kw"
                  ? `Auto layout — ${targetKw} kW target`
                  : "Auto layout — fill max"}
            </Button>
            <Button
              variant={studioTool === "place_panel" ? "default" : "outline"}
              size="sm"
              className="mt-1.5 w-full"
              disabled={!state.roof || drawingRoof}
              onClick={() => setActiveStudioTool("place_panel")}
            >
              <Square className="mr-1 h-3.5 w-3.5" />
              {studioTool === "place_panel" ? "Placing… click map (Esc / click again cancel)" : "Manual place — click map"}
            </Button>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={selectedPanelIds.length === 0}
                onClick={toggleSelectedPanelLock}
              >
                {selectedPanelIds.length > 0 &&
                selectedPanelIds.every(
                  (id) => placedPanels.find((panel) => panel.id === id)?.is_locked
                ) ? (
                  <><Unlock className="mr-1 h-3.5 w-3.5" /> Unlock</>
                ) : (
                  <><Lock className="mr-1 h-3.5 w-3.5" /> Lock</>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={selectedPanelIds.length === 0}
                onClick={duplicateSelectedPanels}
              >
                <Copy className="mr-1 h-3.5 w-3.5" /> Duplicate
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-red-600"
                disabled={selectedPanelIds.length === 0}
                onClick={deleteSelectedPanel}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={placedPanels.length === 0}
                onClick={clearPanels}
              >
                Clear all
              </Button>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
              Panel pe click = select. Bahar click = deselect. Duplicate = copy selected (thoda offset). Shift+click = multi. Magnet = snap.
            </p>
          </div>
          </>
          ) : null}


          {inspectorMode === "eng" ? (
          <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 dark:border-violet-900/40 dark:bg-violet-950/25">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-violet-900 dark:text-violet-100">
                Engineering
              </p>
              <span className="text-[10px] font-bold uppercase tracking-wide text-violet-600/80 dark:text-violet-300/80">
                Phase 3 · advisory
              </span>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-violet-900/75 dark:text-violet-100/70">
              Layout checks + planning stringing. Does not block Save. SLD here is studio-only — not
              on the customer proposal.
            </p>

            <div className="mt-2 space-y-1.5">
              {engineeringWarnings.length === 0 ? (
                <p className="rounded-lg bg-white/70 px-2.5 py-2 text-[11px] font-semibold text-emerald-800 dark:bg-white/[0.06] dark:text-emerald-200">
                  No engineering issues
                </p>
              ) : (
                engineeringWarnings.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-lg px-2.5 py-2 text-[11px] ${
                      item.severity === "error"
                        ? "bg-rose-100/90 text-rose-950 dark:bg-rose-950/50 dark:text-rose-100"
                        : item.severity === "warn"
                          ? "bg-amber-100/90 text-amber-950 dark:bg-amber-950/45 dark:text-amber-100"
                          : "bg-white/80 text-slate-700 dark:bg-white/[0.06] dark:text-slate-200"
                    }`}
                  >
                    <p className="flex items-start gap-1.5 font-bold">
                      <AlertTriangle
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          item.severity === "info" ? "opacity-50" : ""
                        }`}
                      />
                      <span>
                        {item.severity === "error"
                          ? "Error"
                          : item.severity === "warn"
                            ? "Warn"
                            : "Info"}
                        {" · "}
                        {item.title}
                      </span>
                    </p>
                    <p className="mt-0.5 pl-5 text-[10px] font-medium leading-snug opacity-90">
                      {item.detail}
                    </p>
                  </div>
                ))
              )}
            </div>

            <details className="my-2 rounded-lg border bg-background p-2 text-xs">
              <summary className="cursor-pointer font-semibold">Site electricity use</summary>
              {siteLoads.map((load) => (
                <div key={load.id} className="mt-2 grid grid-cols-2 gap-1 border-b pb-2">
                  <input aria-label="Load name" maxLength={80} className="col-span-2 rounded border bg-background p-1" value={load.label}
                    onChange={(event) => { const label = event.target.value; setSiteLoads((items) => items.map((item) => item.id === load.id ? { ...item, label } : item)); setPanelDirty(true); }} />
                  {([["quantity", "Quantity", 1, 10000], ["watts", "Watts each", 0, 1000000], ["dayHours", "Day hours", 0, 24], ["nightHours", "Night hours", 0, 24]] as const).map(([field, label, min, max]) => (
                    <label key={field}>{label}<input type="number" min={min} max={max} readOnly={field === "quantity" && !!load.sourceFeatureId} step={field === "quantity" ? 1 : "any"} className="w-full rounded border bg-background p-1"
                      value={load[field]} onChange={(event) => { const value = Math.max(min, Math.min(max, Number(event.target.value))); setSiteLoads((items) => items.map((item) => item.id === load.id ? { ...item, [field]: field === "quantity" ? Math.round(value) : value } : item)); setPanelDirty(true); }} /></label>
                  ))}
                  <button type="button" className="text-left underline" onClick={() => { setSiteLoads((items) => items.filter((item) => item.id !== load.id)); setPanelDirty(true); }}>Remove</button>
                </div>
              ))}
              {mapLabels.flatMap((feature) => {
                const quantity = siteFeatureLights(feature).length;
                if (!quantity || siteLoads.some((load) => load.sourceFeatureId === feature.id)) return [];
                return [<Button key={feature.id} type="button" size="sm" variant="outline" className="mt-2 mr-1"
                  disabled={siteLoads.length >= 100} onClick={() => {
                    setSiteLoads((items) => items.some((item) => item.sourceFeatureId === feature.id) ? items : [
                      ...items, { id: crypto.randomUUID(), sourceFeatureId: feature.id, label: (feature.text + " lights").slice(0, 80),
                        quantity, watts: 0, dayHours: 0, nightHours: 0 },
                    ]);
                    setPanelDirty(true);
                  }}>Use {quantity} lights · {feature.text}</Button>];
              })}
              <Button type="button" size="sm" variant="outline" className="mt-2" disabled={siteLoads.length >= 100}
                onClick={() => { setSiteLoads((items) => [...items, { id: crypto.randomUUID(), label: "New load", quantity: 1, watts: 0, dayHours: 0, nightHours: 0 }]); setPanelDirty(true); }}>Add load</Button>
            </details>
            <label className="mt-2 block text-xs font-semibold">
              Inverter model
              <select className="mt-1 w-full rounded-lg border bg-background p-2 text-xs"
                value={inverterId} onChange={(event) => { setInverterId(event.target.value); setPanelDirty(true); }}>
                <option value="">Choose an exact inverter</option>
                {engineeringLibrary.inverters.filter((entry) => !isEquipmentDiscontinued(engineeringLibrary, entry.id)
                  && entry.phase === proposalInverterPhase(entry.ratedAcKw, entry.phase)).map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.manufacturer} {entry.model} · {entry.phase === "three_phase" ? "3-phase" : "1-phase"}</option>
                ))}
              </select>
            </label>
            {engineering?.errors.map((error) => <p className="mt-2 text-xs text-red-700 dark:text-red-300" key={error}>{error}</p>)}
            {stringingEstimate ? (
              <div className="mt-3 border-t border-violet-200/80 pt-3 dark:border-violet-800/50">
                <p className="text-[10px] font-bold uppercase tracking-wide text-violet-700/80 dark:text-violet-300/80">
                  Stringing (planning)
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {[
                    ["Modules per string", engineering?.stringSizes.join(" + ") ?? "Pending"],
                    ["Strings", String(stringingEstimate.stringCount)],
                    ["Inverter AC kW", stringingEstimate.suggestedInverterKw.toFixed(1)],
                    ["DC/AC", stringingEstimate.dcAcRatio.toFixed(2)],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-lg bg-white/80 p-2 dark:bg-white/[0.06]"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wide text-violet-500/90">
                        {label}
                      </p>
                      <p className="mt-0.5 text-sm font-extrabold tabular-nums text-violet-950 dark:text-violet-50">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-1.5 text-[10px] leading-snug text-violet-800/75 dark:text-violet-200/70">
                  {stringingEstimate.note}
                </p>
                <DesignStudioSldSchematic
                  className="mt-3 text-violet-900 dark:text-violet-100"
                  stringCount={stringingEstimate.stringCount}
                  stringSizes={engineering?.stringSizes ?? []}
                  panelCount={stringingEstimate.panelCount}
                  inverterKw={stringingEstimate.suggestedInverterKw}
                />
                <Button
                  type="button"
                  size="sm"
                  className="mt-2 w-full bg-violet-700 text-white hover:bg-violet-600"
                  disabled={!sldSheetModel}
                  onClick={() => setSldSheetOpen(true)}
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5" />
                  Open engineering SLD · Print / PDF
                </Button>
                <p className="mt-1 text-[10px] leading-snug text-violet-800/70 dark:text-violet-200/60">
                  Full sheet shows the selected inverter inputs and string assignments. Site-specific protection sizing needs review.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-[10px] text-violet-800/70 dark:text-violet-200/60">
                {mixedArray ? "Multiple solar areas or east–west arrays need a reviewed string plan." : "Place panels from the verified catalog and choose an inverter to check stringing."}
              </p>
            )}
          </div>
          ) : null}

          {inspectorMode === "shadow" && state.roof && <DesignStudioSitePreview roof={state.roof} panels={placedPanels} />}
          {inspectorMode === "shadow" ? (
          <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 dark:border-orange-900/40 dark:bg-orange-950/25">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-orange-950 dark:text-orange-100">
                <Sun className="h-3.5 w-3.5" />
                Shadow
              </p>
              <button
                type="button"
                onClick={() => setShadowEnabled((value) => !value)}
                className={`rounded-md px-2 py-1 text-[10px] font-bold ${
                  shadowEnabled
                    ? "bg-orange-600 text-white"
                    : "bg-white/80 text-orange-800 dark:bg-white/10 dark:text-orange-100"
                }`}
              >
                {shadowEnabled ? "On" : "Off"}
              </button>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-orange-900/80 dark:text-orange-100/70">
              {mobileViewOnly
                ? "Turn Shadow on, pick a time sample, optionally adjust plant roof height to check cast. Layout edits stay on tablet or computer."
                : "Use the map location, panel height and object sizes to estimate shade. Choose any date and time, or use the seasonal shortcuts."}
            </p>
            <label className="mt-2 block text-[10px] font-bold uppercase tracking-wide text-orange-700/90 dark:text-orange-200/80">
              Panel height above ground (ft)
              <input
                type="text"
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                disabled={!shadowEnabled}
                value={plantRoofHeightText}
                onFocus={() => {
                  plantRoofHeightFocusedRef.current = true;
                  // Select all so replacing 0 is one tap on iPad.
                  if (plantRoofHeightText === "0") {
                    setPlantRoofHeightText("");
                  }
                }}
                onBlur={() => {
                  plantRoofHeightFocusedRef.current = false;
                  const parsed = Number(plantRoofHeightText.replace(/,/g, "").trim());
                  const next = Number.isFinite(parsed)
                    ? Math.min(500, Math.max(0, parsed))
                    : 0;
                  setPlantRoofHeightFt(next);
                  setPlantRoofHeightText(String(next));
                }}
                onChange={(event) => {
                  const raw = event.target.value;
                  // Allow empty / partial decimals while typing (critical on iPad).
                  if (raw === "" || raw === "." || raw === "-" || /^\d*\.?\d*$/.test(raw)) {
                    setPlantRoofHeightText(raw);
                    if (raw !== "" && raw !== "." && raw !== "-") {
                      const n = Number(raw);
                      if (Number.isFinite(n) && n >= 0) {
                        setPlantRoofHeightFt(Math.min(500, n));
                      }
                    }
                  }
                }}
                placeholder="e.g. 40"
                className="mt-1 w-full rounded-lg border border-orange-200/80 bg-white px-2.5 py-2 text-xs font-semibold tabular-nums text-orange-950 disabled:opacity-40 dark:border-orange-800/50 dark:bg-white/[0.06] dark:text-orange-50"
              />
            </label>
            <p className="mt-1 text-[10px] text-orange-800/70 dark:text-orange-200/60">
              Use 0 for ground level, or enter the height of the roof or canopy where the panels sit.
            </p>
            <label className="mt-2 block text-xs font-semibold">
              Analyze
              <select className="ml-2 rounded border bg-background p-1" value={shadowScope}
                onChange={(event) => setShadowScope(event.target.value === "section" ? "section" : "all")}>
                <option value="all">All panels at this height</option>
                <option value="section">Selected solar area ({activeRoofIndex + 1})</option>
              </select>
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <label>Date (IST)<input className="w-full rounded border bg-background p-1" type="date"
                value={customShadowDay} onChange={(event) => setCustomShadowDay(event.target.value)} disabled={!shadowEnabled} /></label>
              <label>Time (IST)<input className="w-full rounded border bg-background p-1" type="time"
                value={customShadowTime} onChange={(event) => setCustomShadowTime(event.target.value)} disabled={!shadowEnabled || !customShadowDay} /></label>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {SHADOW_SOLSTICE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!shadowEnabled}
                  onClick={() => {
                    setShadowPresetId(preset.id);
                    setCustomShadowDay("");
                    setShadowHourFine(null);
                  }}
                  className={`rounded-lg border px-2 py-1.5 text-left text-[10px] font-semibold disabled:opacity-40 ${
                    shadowPresetId === preset.id && shadowEnabled && !customShadowDay
                      ? "border-orange-600 bg-orange-600 text-white"
                      : "border-orange-200/80 bg-white/80 text-orange-950 dark:border-orange-800/50 dark:bg-white/[0.06] dark:text-orange-50"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {shadowEnabled && activeShadowPreset && !customShadowDay ? (
              <label className="mt-2 block text-[10px] font-bold uppercase tracking-wide text-orange-700/90 dark:text-orange-200/80">
                Fine hour (IST) ·{" "}
                {shadowHourFine ?? activeShadowPreset.hourIst}
                :00
                <input
                  type="range"
                  min={7}
                  max={17}
                  step={1}
                  disabled={!shadowEnabled}
                  value={shadowHourFine ?? activeShadowPreset.hourIst}
                  onChange={(event) => setShadowHourFine(Number(event.target.value))}
                  className="mt-1 w-full accent-orange-600 disabled:opacity-40"
                />
              </label>
            ) : null}
            {shadowEnabled && shadowAnalysis && !shadowAnalysis.usableDaylight ? (
              <p className="mt-2 text-xs">Sun is below or too close to the horizon. Choose a daylight time to check obstruction shade.</p>
            ) : shadowEnabled && shadowAnalysis ? (
              <div className="mt-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["Sun alt", `${shadowAnalysis.sun.altitudeDeg.toFixed(0)}°`],
                    ["Mean shade", `${(shadowAnalysis.meanShadeFraction * 100).toFixed(0)}%`],
                    ["Shade-free", `${shadowAnalysis.shadeFreePanelSqft.toLocaleString("en-IN")} sq.ft`],
                    ["Panels hit", String(shadowAnalysis.shadedPanelCount)],
                    ["Cast on map", String(shadowAnalysis.castingObstructionCount)],
                    ["Skipped", String(shadowAnalysis.skippedObstructionCount)],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-lg bg-white/80 p-2 dark:bg-white/[0.06]"
                    >
                      <p className="text-[10px] font-bold uppercase tracking-wide text-orange-500/90">
                        {label}
                      </p>
                      <p className="mt-0.5 text-sm font-extrabold tabular-nums text-orange-950 dark:text-orange-50">
                        {value}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] leading-snug text-orange-800/75 dark:text-orange-200/70">
                  {shadowAnalysis.disclaimer}
                  {state.obstructions.length === 0
                    ? " Add tanks/trees with height to see cast shadows."
                    : shadowAnalysis.castingObstructionCount === 0
                      ? " No cast yet — check object height / datum. Trees shorter than plant roof height cast 0."
                      : ""}
                </p>
                <p className="text-[10px] text-orange-800/70 dark:text-orange-200/60">
                  Map: dark area shows the shadow. Warm panels show where it falls. Annual energy loss needs weather and electrical modelling.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-[10px] text-orange-800/70 dark:text-orange-200/60">
                {placedPanels.length === 0
                  ? "Place panels to run shade analysis."
                  : "Turn Shadow On to preview solstice samples."}
              </p>
            )}
          </div>
          ) : null}

          {inspectorMode === "roof" ? (
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <p className="text-xs font-extrabold text-slate-900 dark:text-white">Obstructions</p>
              <span className="text-[11px] font-bold text-slate-400">{state.obstructions.length}</span>
            </div>
            <div className="mt-2 space-y-2">
              {state.obstructions.length === 0 ? (
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Add tanks, trees or chimneys from the left toolbar.
                </p>
              ) : (
                state.obstructions.map((obstruction) => {
                  const isSelected = state.selectedObstructionId === obstruction.id;
                  const minRadius = MIN_OBSTRUCTION_RADIUS_FT[obstruction.type];
                  return (
                    <div
                      key={obstruction.id}
                      className={`rounded-lg border ${
                        isSelected
                          ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
                          : "border-slate-200 dark:border-white/10"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          dispatch({ type: "SELECT_OBSTRUCTION", id: obstruction.id })
                        }
                        className="w-full p-2 text-left"
                      >
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          {OBSTRUCTION_LABELS[obstruction.type]}
                        </span>
                        <span className="ml-2 text-[10px] text-slate-500">
                          {obstruction.height_ft} ft{" "}
                          {obstructionHeightDatum(obstruction) === "agl" ? "AGL" : "roof"}
                          {obstructionHeightDatum(obstruction) === "agl" ? (
                            <>
                              {" "}
                              · eff{" "}
                              {effectiveShadowHeightAboveRoofFt(
                                obstruction,
                                plantRoofHeightFt
                              ).toFixed(0)}{" "}
                              ft
                            </>
                          ) : null}
                        </span>
                      </button>
                      {isSelected && selectedObstruction?.id === obstruction.id && !mobileViewOnly ? (
                        <div className="space-y-2 border-t border-blue-200/70 px-2 pb-2 pt-2 dark:border-blue-800/50">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              {obstructionHeightDatum(selectedObstruction) === "agl"
                                ? "Height AGL (ft)"
                                : "Height above roof (ft)"}
                              <input
                                type="text"
                                inputMode="decimal"
                                enterKeyHint="done"
                                autoComplete="off"
                                value={obsHeightText}
                                onFocus={() => {
                                  obsHeightFocusedRef.current = true;
                                  if (obsHeightText === "0") setObsHeightText("");
                                }}
                                onBlur={() => {
                                  obsHeightFocusedRef.current = false;
                                  const parsed = Number(
                                    obsHeightText.replace(/,/g, "").trim()
                                  );
                                  const next = Number.isFinite(parsed)
                                    ? Math.min(500, Math.max(0, parsed))
                                    : 0;
                                  setObsHeightText(String(next));
                                  dispatch({
                                    type: "UPDATE_OBSTRUCTION",
                                    obstruction: {
                                      ...selectedObstruction,
                                      height_ft: next,
                                    },
                                  });
                                }}
                                onChange={(event) => {
                                  const raw = event.target.value;
                                  if (
                                    raw === "" ||
                                    raw === "." ||
                                    raw === "-" ||
                                    /^\d*\.?\d*$/.test(raw)
                                  ) {
                                    setObsHeightText(raw);
                                    if (raw !== "" && raw !== "." && raw !== "-") {
                                      const n = Number(raw);
                                      if (Number.isFinite(n) && n >= 0) {
                                        dispatch({
                                          type: "UPDATE_OBSTRUCTION",
                                          obstruction: {
                                            ...selectedObstruction,
                                            height_ft: Math.min(500, n),
                                          },
                                        });
                                      }
                                    }
                                  }
                                }}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs tabular-nums dark:border-white/10 dark:bg-slate-950"
                              />
                            </label>
                            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              Object radius (ft)
                              <input
                                type="text"
                                inputMode="decimal"
                                enterKeyHint="done"
                                autoComplete="off"
                                value={obsRadiusText}
                                onFocus={() => {
                                  obsRadiusFocusedRef.current = true;
                                }}
                                onBlur={() => {
                                  obsRadiusFocusedRef.current = false;
                                  const parsed = Number(
                                    obsRadiusText.replace(/,/g, "").trim()
                                  );
                                  const next = Number.isFinite(parsed)
                                    ? Math.min(500, Math.max(0, parsed))
                                    : minRadius;
                                  setObsRadiusText(String(next));
                                  dispatch({
                                    type: "UPDATE_OBSTRUCTION",
                                    obstruction: {
                                      ...selectedObstruction,
                                      radius_ft: next,
                                    },
                                  });
                                }}
                                onChange={(event) => {
                                  const raw = event.target.value;
                                  if (
                                    raw === "" ||
                                    raw === "." ||
                                    /^\d*\.?\d*$/.test(raw)
                                  ) {
                                    setObsRadiusText(raw);
                                    if (raw !== "" && raw !== ".") {
                                      const n = Number(raw);
                                      // Live update without clamping to min so typing "3.5" works.
                                      if (Number.isFinite(n) && n >= 0) {
                                        dispatch({
                                          type: "UPDATE_OBSTRUCTION",
                                          obstruction: {
                                            ...selectedObstruction,
                                            radius_ft: Math.min(500, n),
                                          },
                                        });
                                      }
                                    }
                                  }
                                }}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs tabular-nums dark:border-white/10 dark:bg-slate-950"
                              />
                            </label>
                          </div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            Height measured from
                            <select
                              value={obstructionHeightDatum(selectedObstruction)}
                              onChange={(event) =>
                                dispatch({
                                  type: "UPDATE_OBSTRUCTION",
                                  obstruction: {
                                    ...selectedObstruction,
                                    height_datum: event.target.value as
                                      | "above_roof"
                                      | "agl",
                                  },
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
                            >
                              <option value="above_roof">
                                Roof (tank / chimney / parapet)
                              </option>
                              <option value="agl">Ground AGL (tree / neighbour)</option>
                            </select>
                          </label>
                          {obstructionHeightDatum(selectedObstruction) === "agl" ? (
                            <p className="text-[10px] text-slate-500">
                              Cast on array = max(0, {selectedObstruction.height_ft} −{" "}
                              {plantRoofHeightFt}) ={" "}
                              {effectiveShadowHeightAboveRoofFt(
                                selectedObstruction,
                                plantRoofHeightFt
                              ).toFixed(0)}{" "}
                              ft above roof.
                            </p>
                          ) : (
                            <p className="text-[10px] text-slate-500">
                              Panel placement keeps at least {minRadius} ft clear of this object.
                            </p>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="w-full text-red-600"
                            onClick={() =>
                              dispatch({
                                type: "DELETE_OBSTRUCTION",
                                id: selectedObstruction.id,
                              })
                            }
                          >
                            <Trash2 className="mr-1 h-4 w-4" /> Remove obstruction
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
          ) : null}

          </div>
        </aside>

        <div className="col-span-2 lg:col-span-3">
          <DesignStudioMetricsStrip
            panels={placedPanels.length}
            dcKw={placedPanels.length ? dcKwLive : null}
            coveragePct={placedPanels.length ? panelMetrics.coveragePct : null}
            remainingSqft={placedPanels.length ? panelMetrics.remainingAreaSqft : null}
            yieldAnnualKwh={yieldEstimate?.annualKwh ?? null}
            roofAreaSqft={displayedMetrics?.areaSqft ?? null}
            azimuthDeg={selectedRoofMetrics?.azimuthDeg ?? displayedMetrics?.azimuthDeg ?? null}
            warning={
              engineeringWarnings.find((w) => w.severity === "error" || w.severity === "warn")
                ?.title ?? areaWarning
            }
          />
        </div>
      </div>

      {sldSheetOpen && sldSheetModel ? (
        <DesignStudioSldSheetViewer
          model={sldSheetModel}
          projectId={projectId}
          onClose={() => setSldSheetOpen(false)}
        />
      ) : null}
      {designPackOpen && designPackModel ? (
        <DesignStudioPackSheetViewer
          model={designPackModel}
          projectId={projectId}
          onClose={() => setDesignPackOpen(false)}
        />
      ) : null}
    </main>
  );
}
