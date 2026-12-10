import { siteFeatureLights } from "@/lib/design-studio-site-feature";
import type { ProjectPanelLayout } from "@/lib/panel-layout";
import type { ProjectSiteLayout } from "@/lib/site-layout";

export function ProposalLinkedSitePlan({ site, layout }: {
  site: ProjectSiteLayout;
  layout: ProjectPanelLayout;
}) {
  const areas = site.roof_geojson.type === "Polygon"
    ? [site.roof_geojson.coordinates]
    : site.roof_geojson.coordinates;
  const features = layout.map_labels ?? [];
  const points = [...areas.flat(2), ...features.flatMap((feature) => feature.kind === "line" || feature.kind === "area" ? feature.vertices : [[feature.lng, feature.lat]])];
  if (points.length === 0) return null;
  const eastScale = Math.cos((site.center_lat ?? points[0]![1]) * Math.PI / 180);
  const xValues = points.map(([lng]) => lng * eastScale);
  const yValues = points.map(([, lat]) => lat);
  const minX = Math.min(...xValues);
  const maxY = Math.max(...yValues);
  const scale = Math.max((Math.max(...xValues) - minX) / 680, (maxY - Math.min(...yValues)) / 460);
  if (!(scale > 0)) return null;
  const project = ([lng, lat]: number[]) => [20 + (lng * eastScale - minX) / scale, 20 + (maxY - lat) / scale];
  const path = (rings: number[][][]) => rings.map((ring) => "M" + ring.map((point) => project(point).join(",")).join("L") + "Z").join(" ");
  return (
    <section data-issued-site-plan="" aria-label="Saved site plan" className="mx-auto my-5 max-w-[210mm] bg-white p-8 text-slate-900 print:break-before-page">
      <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">Design revision {layout.version_number}</p>
      <h2 className="mb-4 mt-2 text-3xl font-semibold">Your solar site plan</h2>
      <div className="grid grid-cols-3 gap-3 border-y border-slate-200 py-4 text-sm">
        <div><strong className="block">{site.roof_area_sqft.toLocaleString("en-IN", { maximumFractionDigits: 0 })} sq ft</strong>Mapped solar areas</div>
        <div><strong className="block">{layout.panel_count}</strong>Placed modules</div>
        <div><strong className="block">{layout.dc_capacity_kw.toFixed(2)} kWp</strong>DC capacity</div>
      </div>
      <svg role="img" aria-label="Solar areas and panel layout, north up" viewBox="0 0 740 510" className="mt-4 w-full rounded-lg bg-slate-50">
        {areas.map((rings, index) => <path key={index} d={path(rings)} fill="#ccfbf1" fillRule="evenodd" stroke="#0f766e" />)}
        {layout.panels_geojson.map((panel) => <path key={panel.id} d={path(panel.footprint_geojson.coordinates)} fill="#0f2942" stroke="#f8fafc" />)}
        {features.map((feature) => {
          if (feature.kind !== "line" && feature.kind !== "area") return null;
          const points = feature.vertices.map((vertex) => project(vertex).join(",")).join(" ");
          return feature.kind === "area"
            ? <polygon key={feature.id} points={points} fill="#14b8a622" stroke="#0f766e" />
            : <g key={feature.id}><polyline points={points} fill="none" stroke="#d97706" strokeWidth="2" />
                {siteFeatureLights(feature).map((point, index) => {
                  const [cx, cy] = project(point);
                  return <circle key={index} cx={cx} cy={cy} r="2.5" fill="#f59e0b" />;
                })}
              </g>;
        })}
        {features.map((label) => {
          const [x, y] = project([label.lng, label.lat]);
          if (x < 0 || x > 740 || y < 0 || y > 510) return null;
          return <g key={label.id}><circle cx={x} cy={y} r="3" fill="#0f766e" /><text x={x + 5} y={y - 4} fontSize="11" fill="#0f172a">{label.text}</text></g>;
        })}
        <text x="708" y="27" fill="#334155" fontSize="13">↑ N</text>
      </svg>
      {!!layout.site_loads?.length && (
        <div className="mt-5">
          <h3 className="font-semibold">Estimated daily electricity use</h3>
          <table className="mt-2 w-full text-left text-sm">
            <thead><tr><th>Load</th><th>Connected kW</th><th>Day kWh</th><th>Night kWh</th></tr></thead>
            <tbody>{layout.site_loads.map((load) => {
              const kw = load.quantity * load.watts / 1000;
              return <tr key={load.id} className="border-t"><td>{load.label} × {load.quantity}</td><td>{kw.toFixed(2)}</td><td>{(kw * load.dayHours).toFixed(2)}</td><td>{(kw * load.nightHours).toFixed(2)}</td></tr>;
            })}</tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-600">Mapped area is an estimate. Confirm on-site dimensions and clearances before installation.</p>
    </section>
  );
}
