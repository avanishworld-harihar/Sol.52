"use client";

import { useState } from "react";
import type { PlacedPanel } from "@/lib/panel-layout";
import type { RoofGeometry } from "@/lib/site-layout";

export function DesignStudioSitePreview({ roof, panels }: { roof: RoofGeometry; panels: PlacedPanel[] }) {
  const [view, setView] = useState("45");
  const areas = roof.type === "Polygon" ? [roof.coordinates] : roof.coordinates;
  const rings = areas.flat();
  if (!rings[0]?.[0]) return null;
  const [originX, originY] = rings[0][0];
  const eastScale = Math.cos(originY * Math.PI / 180);
  const angle = Number(view) * Math.PI / 180;
  const transform = ([lng, lat]: number[]) => {
    const east = (lng - originX) * eastScale;
    const north = lat - originY;
    return [
      east * Math.cos(angle) - north * Math.sin(angle),
      (east * Math.sin(angle) + north * Math.cos(angle)) * -0.55,
    ];
  };
  const points = rings.flatMap((ring) => ring.map(transform));
  const minX = Math.min(...points.map(([x]) => x));
  const minY = Math.min(...points.map(([, y]) => y));
  const width = Math.max(...points.map(([x]) => x)) - minX;
  const height = Math.max(...points.map(([, y]) => y)) - minY;
  const scale = Math.max(width / 284, height / 145);
  if (!(scale > 0)) return null;
  const project = (point: number[], lift = 0) => {
    const [x, y] = transform(point);
    return `${18 + (x - minX) / scale},${22 + (y - minY) / scale - lift}`;
  };
  const path = (shape: number[][][], lift = 0) => shape.map((ring) =>
    "M" + ring.map((point) => project(point, lift)).join("L") + "Z").join(" ");
  return (
    <details className="rounded-xl border bg-background p-3 text-xs">
      <summary className="cursor-pointer font-semibold">Isometric layout preview</summary>
      <div className="mt-2 flex gap-1">
        {["45", "135", "225", "315"].map((angle) => (
          <button type="button" key={angle} aria-pressed={view === angle} onClick={() => setView(angle)}
            className="rounded border px-2 py-1 aria-pressed:bg-teal-700 aria-pressed:text-white">{angle}°</button>
        ))}
      </div>
      <svg viewBox="0 0 320 188" role="img" aria-label="Isometric preview of solar areas and panels"
        className="mt-2 w-full rounded bg-slate-100">
        {areas.map((shape, index) => (
          <path key={index} d={path(shape)} fill="#ccfbf1" fillRule="evenodd" stroke="#0f766e" />
        ))}
        {panels.map((panel) => (
          <path key={panel.id} d={path(panel.footprint_geojson.coordinates, 2)}
            fill="#0f2942" stroke="#f8fafc" strokeWidth="0.45" />
        ))}
      </svg>
      <p className="mt-2 text-slate-500">Illustrative view of the layout. Use Shadow Analysis for shade estimates.</p>
    </details>
  );
}
