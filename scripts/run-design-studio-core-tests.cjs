/**
 * Behavioral checks against the real Design Studio TypeScript modules.
 * A tiny TypeScript require hook keeps this repository test-runner agnostic.
 */
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const repoRoot = path.resolve(__dirname, "..");
const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function resolveAlias(request, parent, isMain, options) {
  const resolvedRequest = request.startsWith("@/")
    ? path.join(repoRoot, request.slice(2))
    : request;
  return originalResolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

require.extensions[".ts"] = function compileTypeScript(module, filename) {
  const source = require("node:fs").readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

const {
  calculateRoofMetrics,
  normalizeRoofPolygon,
} = require("../components/site-layout/core/geometry.ts");
const {
  autoPackPanels,
  buildBuildablePolygons,
  validatePanelChanges,
  createManualPanelAt,
  footprintInsideBuildable,
} = require("../components/site-layout/core/panel-placement.ts");
const {
  analyzePanelShadows,
  dateAtIst,
  sunPoseAt,
  shadowLengthM,
  obstructionShadowPolygon,
  effectiveShadowHeightAboveRoofFt,
} = require("../lib/design-studio-shadow.ts");
const { lineString, polygon } = require("@turf/helpers");
const distance = require("@turf/length").default;
const SunCalc = require("suncalc");
const { centerSatelliteMapOnGps, parseLatLngText, parseSeparateLatLng } = require("../lib/site-layout-gps.ts");

const farmhouseGps = { lat: 24.70018, lng: 80.74133 };
assert.deepEqual(parseLatLngText("24.70018, 80.74133"), { ...farmhouseGps, source: "paste" });
assert.deepEqual(parseLatLngText("Lat 24.70018, Long 80.74133"), { ...farmhouseGps, source: "stamp" });
assert.deepEqual(parseLatLngText("Lat 24.70018\u00b0 Long 80.74133\u00b0"), { ...farmhouseGps, source: "stamp" });
assert.equal(parseSeparateLatLng("", ""), null);
assert.equal(parseSeparateLatLng("24.70018", ""), null);
assert.deepEqual(parseSeparateLatLng("0", "0"), { lat: 0, lng: 0, source: "paste" });

const { buildMeasuredRectangle, convertRectangleUnits } = require("../components/site-layout/core/measured-rectangle.ts");
const rectangleDimensions = { unit: "m", length: "30", width: "5" };
const anchor = [80.74, 24.7];
const direction = [80.741, 24.7];
const rectangle = buildMeasuredRectangle([anchor, direction, [80.741, 24.701]], rectangleDimensions);
assert.equal(rectangle.length, 4);
assert.deepEqual(rectangle[0], anchor);
assert.ok(rectangle[2][1] > rectangle[1][1], "third click picks the width side");
assert.ok(Math.abs(distance(lineString(rectangle.slice(0, 2)), { units: "meters" }) - 30) < 0.001);
assert.ok(Math.abs(distance(lineString(rectangle.slice(1, 3)), { units: "meters" }) - 5) < 0.001);
const metricRoof = normalizeRoofPolygon({ type: "Polygon", coordinates: [rectangle] });
assert.ok(Math.abs(calculateRoofMetrics(metricRoof).areaSqm - 150) < 0.001);
const feet = convertRectangleUnits(rectangleDimensions, "ft");
assert.deepEqual(convertRectangleUnits(feet, "m"), rectangleDimensions);
const otherSide = buildMeasuredRectangle([anchor, direction, [80.741, 24.699]], feet);
assert.ok(otherSide[2][1] < otherSide[1][1]);
assert.ok(Math.abs(distance(lineString(otherSide.slice(0, 2)), { units: "meters" }) - 30) < 0.001);
assert.equal(buildMeasuredRectangle([anchor, direction, direction], rectangleDimensions), null);
assert.equal(buildMeasuredRectangle([anchor, direction, [80.741, 24.701]], { ...rectangleDimensions, width: "" }), null);

const openRing = {
  type: "Polygon",
  coordinates: [[[77, 23], [77.001, 23], [77.001, 23.001], [77, 23.001]]],
};
const normalized = normalizeRoofPolygon(openRing);
assert.ok(normalized, "valid open ring should normalize");
assert.deepEqual(
  normalized.coordinates[0][0],
  normalized.coordinates[0].at(-1),
  "normalization should close the ring"
);
assert.equal(
  normalizeRoofPolygon({
    ...openRing,
    coordinates: [openRing.coordinates[0], [[77, 23], ["bad", 23], [77, 23.1]]],
  }),
  null,
  "a malformed roof void must invalidate the polygon, not disappear"
);

const secondRoof = { ...normalized, coordinates: normalized.coordinates.map((ring) =>
  ring.map(([lng, lat]) => [lng + 0.002, lat])) };
const solarAreas = buildBuildablePolygons({
  type: "MultiPolygon",
  coordinates: [normalized.coordinates, secondRoof.coordinates],
}, []);
const movablePanel = createManualPanelAt({
  lng: 77.0025, lat: 23.0005, orientation: "portrait",
  panelSpec: { model: "Test", wattage: 550, width_mm: 1100, height_mm: 2200 },
  sectionIndex: 0,
});
assert.ok(movablePanel);
const movedPanel = validatePanelChanges(solarAreas, [movablePanel], []);
assert.equal(movedPanel.panels[0].section_index, 1, "the destination determines the section");
assert.match(validatePanelChanges(solarAreas, [movablePanel], [movablePanel]).error, /overlap/i);

const { BUILT_IN_EQUIPMENT_LIBRARY } = require("../lib/equipment-library.ts");
const { buildDesignStudioSldModel } = require("../lib/design-studio-sld-model.ts");
const { calculateStudioEquipment } = require("../lib/design-studio-equipment.ts");
const { estimateStringing } = require("../lib/design-studio-stringing.ts");
const datedModule = BUILT_IN_EQUIPMENT_LIBRARY.modules.find((entry) => entry.watt === 700 && entry.widthMm && entry.heightMm);
const hybrid = BUILT_IN_EQUIPMENT_LIBRARY.inverters.find((entry) => entry.model === "PHIT-15K-ETLV");
assert.ok(datedModule && hybrid, "expected regression fixtures in the equipment catalog");
const exactPanel = {
  catalog_id: datedModule.id, manufacturer: datedModule.manufacturer, model: datedModule.model,
  wattage: datedModule.watt, width_mm: datedModule.widthMm, height_mm: datedModule.heightMm,
};
const engineering = calculateStudioEquipment(BUILT_IN_EQUIPMENT_LIBRARY, exactPanel, 22, hybrid.id);
assert.ok(engineering && engineering.status !== "invalid");
const sld = buildDesignStudioSldModel({
  engineering, projectName: "Regression site", panelSpec: exactPanel, panelTiltDeg: 15,
  stringing: estimateStringing({ panelSpec: exactPanel, panelCount: 22 }),
});
assert.equal(sld.phaseLabel, "3φ");
assert.equal(sld.mpptCount, 4);
assert.equal(sld.dcCapacityKwp, 15.4);
assert.deepEqual(sld.strings.map((row) => [row.mpptNo, row.modules]),
  engineering.mpptAssignments.flatMap((entry) => entry.stringSizes.map((size) => [entry.mppt, size])));
assert.equal(sld.protectionSchedule.length, 0, "site protection must await review");

const { siteFeatureSchema, siteFeatureLights, measureSiteFeature } = require("../lib/design-studio-site-feature.ts");
const boundary = siteFeatureSchema.parse({
  kind: "line", id: "wall", text: "Boundary", lng: 77, lat: 23, lightSpacingM: 3,
  vertices: [[77, 23], [77.00005, 23], [77.00005, 23.00005]],
});
const measured = measureSiteFeature(boundary).metres;
assert.equal(siteFeatureLights(boundary).length, 1 + Math.floor(measured / 3));
assert.ok(siteFeatureLights(boundary).at(-1)[1] > 23, "spacing continues around corners");
assert.equal(siteFeatureSchema.safeParse({ ...boundary, lightSpacingM: 0 }).success, false);
assert.equal(siteFeatureSchema.parse({ id: "legacy", text: "Meter", lng: 77, lat: 23 }).kind, undefined);

const shortEdgeFirst = normalizeRoofPolygon({
  type: "Polygon",
  coordinates: [[[77, 23], [77, 23.0001], [77.001, 23.0001], [77.001, 23], [77, 23]]],
});
assert.ok(shortEdgeFirst);
const azimuth = calculateRoofMetrics(shortEdgeFirst).azimuthDeg;
assert.ok(
  azimuth != null && (Math.abs(azimuth - 90) < 1 || Math.abs(azimuth - 270) < 1),
  `dominant edge should drive azimuth, received ${azimuth}`
);

const concaveRoof = polygon([[
  [0, 0], [10, 0], [10, 10], [6, 10], [6, 7], [5, 6], [4, 7], [4, 10], [0, 10], [0, 0],
]]);
const bridgeAcrossNotch = {
  type: "Polygon",
  coordinates: [[[3, 5], [7, 5], [7, 8], [3, 8], [3, 5]]],
};
assert.equal(
  footprintInsideBuildable(bridgeAcrossNotch, concaveRoof),
  false,
  "panel edges must not bridge a concave roof cut-out"
);

const tinyRoof = normalizeRoofPolygon({
  type: "Polygon",
  coordinates: [[[77, 23], [77.000002, 23], [77.000002, 23.000002], [77, 23.000002], [77, 23]]],
});
assert.ok(tinyRoof);
const panelSpec = { model: "test", width_mm: 1134, height_mm: 2278, wattage: 550 };
const tinyPack = autoPackPanels({
  roof: tinyRoof,
  obstructions: [],
  panelSpec,
  orientation: "portrait",
  setbackFt: 1.5,
  packMode: "fill_max",
});
assert.equal(tinyPack.panelCount, 0, "requested setback must never be silently reduced to zero");

const sampleDate = dateAtIst(2026, 6, 21, 9);
const directSun = SunCalc.getPosition(sampleDate, 23.2599, 77.4126);
const studioSun = sunPoseAt(sampleDate, 23.2599, 77.4126);
assert.ok(Math.abs(studioSun.altitudeDeg - directSun.altitude) < 1e-9);
assert.ok(Math.abs(studioSun.sunBearingDeg - directSun.azimuth) < 1e-9);

const panel = createManualPanelAt({
  lng: 77.4126,
  lat: 23.2599,
  panelSpec,
  orientation: "portrait",
});
assert.ok(panel);
let partialObstruction = null;
let oneShadow = null;
for (let offset = -0.00004; offset <= 0.00004; offset += 0.000002) {
  const obstruction = {
    id: "ob-1",
    type: "chimney",
    lng: 77.4126 + offset,
    lat: 23.2599,
    height_ft: 6,
    radius_ft: 0.25,
    height_datum: "above_roof",
  };
  const result = analyzePanelShadows({
    panels: [panel],
    obstructions: [obstruction],
    date: sampleDate,
    latitudeDeg: 23.2599,
    longitudeDeg: 77.4126,
  });
  if (result.meanShadeFraction > 0.02 && result.meanShadeFraction < 0.95) {
    partialObstruction = obstruction;
    oneShadow = result;
    break;
  }
}
assert.ok(partialObstruction && oneShadow, "test setup should find a partial shadow");
const duplicateShadow = analyzePanelShadows({
  panels: [panel],
  obstructions: [partialObstruction, { ...partialObstruction, id: "ob-2" }],
  date: sampleDate,
  latitudeDeg: 23.2599,
  longitudeDeg: 77.4126,
});
assert.equal(
  duplicateShadow.meanShadeFraction,
  oneShadow.meanShadeFraction,
  "overlapping shadows must be counted once"
);


assert.equal(dateAtIst(2026, 12, 21, 9, 30).toISOString(), "2026-12-21T04:00:00.000Z");
// Published SPA reference at Golden, CO, 2003-10-17 19:30:30 UTC.
const spa = sunPoseAt(new Date("2003-10-17T19:30:30Z"), 39.742476, -105.1786);
assert.ok(Math.abs(spa.altitudeDeg - 39.88838) < 0.1, "altitude agrees with SPA within 0.1°");
assert.ok(Math.abs(spa.sunBearingDeg - 194.34024) < 0.1, "azimuth agrees with SPA within 0.1°");
assert.ok(Math.abs(shadowLengthM(10 / 0.3048, 45) - 10) < 1e-9, "10 m object at 45° casts 10 m");
const destination = require("@turf/destination").default;
const tree = { id: "tree", type: "tree", lng: 80.88, lat: 24.6, height_ft: 25, radius_ft: 1, height_datum: "agl" };
assert.equal(effectiveShadowHeightAboveRoofFt(tree, 12), 13, "farm canopy uses height difference");
assert.equal(obstructionShadowPolygon(tree, 30, 0, 35), null, "tree below tall roof clears the panels");
const tank = { ...tree, id: "tank", type: "water_tank", height_ft: 8, height_datum: "above_roof" };
assert.equal(effectiveShadowHeightAboveRoofFt(tank, 35), 8, "residential tank height is relative to roof");
const roofProjection = obstructionShadowPolygon(tank, 89, 0, 35);
const maxReach = (shadow, origin) => Math.max(...shadow.geometry.coordinates[0].map((point) =>
  distance(lineString([origin, point]), { units: "meters" })));
assert.ok(maxReach(roofProjection, [tree.lng, tree.lat]) < 0.38, "high sun does not get a fake long shadow");
const tallBuilding = { ...tree, id: "building", type: "other", height_ft: 150 };
const commercialShadow = obstructionShadowPolygon(tallBuilding, 10, 0, 50);
assert.ok(maxReach(commercialShadow, [tree.lng, tree.lat]) > 170, "commercial long shade is not clipped at 80 m");
const scenarios = [
  { name: "farm canopy", position: [80.88, 24.60], height: 12, kind: "tree", datum: "agl" },
  { name: "residential rooftop", position: [77.41, 23.25], height: 30, kind: "water_tank", datum: "above_roof" },
  { name: "commercial shed", position: [72.57, 23.02], height: 50, kind: "other", datum: "agl" },
  { name: "ground-mounted plant", position: [73.02, 26.24], height: 0, kind: "tree", datum: "agl" },
];
for (const scenario of scenarios) {
  const [lng, lat] = scenario.position;
  const date = dateAtIst(2026, 12, 21, 10, 30);
  const sun = sunPoseAt(date, lat, lng);
  const center = destination(scenario.position, 6, sun.sunBearingDeg, { units: "meters" }).geometry.coordinates;
  const p = createManualPanelAt({ lng, lat, panelSpec, orientation: "portrait" });
  const obstruction = { id: "demo", type: scenario.kind, lng: center[0], lat: center[1],
    height_ft: 35 + (scenario.datum === "agl" ? scenario.height : 0), radius_ft: 5, height_datum: scenario.datum };
  const inputs = { panels: [p], date, latitudeDeg: lat, longitudeDeg: lng, plantRoofHeightAglFt: scenario.height };
  const shaded = analyzePanelShadows({ ...inputs, obstructions: [obstruction] });
  assert.ok(shaded.usableDaylight && shaded.meanShadeFraction > 0.9, scenario.name + " matches the control shadow");
  assert.equal(analyzePanelShadows({ ...inputs, obstructions: [] }).meanShadeFraction, 0);
  assert.equal(analyzePanelShadows({ ...inputs, date: dateAtIst(2026, 12, 21, 2),
    obstructions: [obstruction] }).shadedPanelCount, 0, "night must not flag panels as obstructed");
  console.log(scenario.name + ": shadow, clear and night checks passed");
}
const { opticalReleaseAction } = require("../components/site-layout/core/optical-gesture.ts");
const restingPointer = { cancelled: false, placingPoint: false, moved: false, panelHit: false, roofCorner: false, clearOnUp: false };
assert.equal(opticalReleaseAction({ ...restingPointer, placingPoint: true, clearOnUp: true }), "place");
assert.equal(opticalReleaseAction({ ...restingPointer, panelHit: true }), "none", "a selected locked panel stays selected");
assert.equal(opticalReleaseAction({ ...restingPointer, moved: true, roofCorner: true }), "move_corner");
assert.equal(opticalReleaseAction({ ...restingPointer, moved: true }), "none", "a pan cannot add a drawing point");
assert.equal(opticalReleaseAction({ ...restingPointer, placingPoint: true, cancelled: true }), "none");
assert.equal(opticalReleaseAction(restingPointer), "map_click");

async function verifyGpsCamera() {
  let point;
  let zoom;
  let mapType;
  let resolveZoom;
  let rejectZoom;
  global.google = { maps: { MaxZoomService: class {
    getMaxZoomAtLatLng(location) {
      assert.deepEqual(location, farmhouseGps);
      return new Promise((resolve, reject) => {
        resolveZoom = resolve;
        rejectZoom = reject;
      });
    }
  } } };
  const map = {
    setMapTypeId: (value) => { mapType = value; },
    getMapTypeId: () => mapType,
    setCenter: (value) => { point = value; },
    getCenter: () => ({ lat: () => point.lat, lng: () => point.lng }),
    setZoom: (value) => { zoom = value; },
    getZoom: () => zoom,
  };
  try {
    let pending = centerSatelliteMapOnGps(map, farmhouseGps, 22, () => true);
    assert.equal(mapType, "satellite");
    assert.deepEqual(point, farmhouseGps);
    resolveZoom({ zoom: 21 });
    await pending;
    assert.equal(zoom, 21);

    pending = centerSatelliteMapOnGps(map, farmhouseGps, 22, () => true);
    rejectZoom(new Error("Coverage unavailable"));
    await pending;
    assert.equal(zoom, 20);
    assert.deepEqual(point, farmhouseGps);

    pending = centerSatelliteMapOnGps(map, farmhouseGps, 22, () => false);
    const newerLocation = { lat: 24.6, lng: 80.8 };
    map.setCenter(newerLocation);
    resolveZoom({ zoom: 22 });
    await pending;
    assert.deepEqual(point, newerLocation);
    assert.equal(zoom, 20);
  } finally {
    delete global.google;
  }
}

verifyGpsCamera().then(() => console.log("design-studio-core-tests: ok")).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
