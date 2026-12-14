"use client";

import { Button } from "@/components/ui/button";
import { Type } from "lucide-react";

import { measureSiteFeature, siteFeatureLights, type SiteFeature } from "@/lib/design-studio-site-feature";
import type { RectangleDimensions } from "../core/measured-rectangle";
import { RectangleDimensionsFields } from "./rectangle-dimensions";

export type DesignStudioMapLabel = SiteFeature;

export function DesignStudioLabelsInspector({
  labels,
  placing,
  onTogglePlacing,
  onRemove,
  draftText,
  onDraftTextChange,
  mobileViewOnly,
  shape, onShapeChange, vertexCount, onFinish, spacing, onSpacingChange, measurement, onMeasurementChange,
  rectangle, onRectangleChange,
}: {
  labels: DesignStudioMapLabel[];
  placing: boolean;
  onTogglePlacing: () => void;
  onRemove: (id: string) => void;
  draftText: string;
  onDraftTextChange: (value: string) => void;
  mobileViewOnly?: boolean;
  shape: "point" | "line" | "area";
  onShapeChange: (shape: "point" | "line" | "area") => void;
  vertexCount: number;
  onFinish: () => void;
  spacing: string;
  measurement: string;
  onMeasurementChange: (value: string) => void;
  onSpacingChange: (value: string) => void;
  rectangle: RectangleDimensions;
  onRectangleChange: (value: RectangleDimensions) => void;
}) {
  if (mobileViewOnly) {
    return (
      <p className="text-[11px] text-slate-500">
        Map labels are viewable on the map. Add or edit on tablet or computer.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5">
        <Type className="h-4 w-4 text-slate-500" aria-hidden />
        <p className="text-xs font-extrabold text-slate-900 dark:text-white">Site features</p>
      </div>
      <p className="text-[10px] leading-relaxed text-slate-500">
        Draw features separately from solar areas. Dimensions are estimated from the map.
      </p>
      <div className="flex flex-wrap gap-1">
        {["Home", "Room", "Workshop", "Gaushala", "Garden", "Parking", "Boundary", "Street",
          "Street light", "Gate", "Inverter", "Meter", "Earth pit", "Lightning arrester"].map((label) => (
          <Button key={label} type="button" size="sm" variant={draftText === label ? "default" : "outline"}
            disabled={placing}
            onClick={() => {
              onDraftTextChange(label);
              onShapeChange(["Boundary", "Street"].includes(label) ? "line" : ["Home", "Room", "Workshop", "Gaushala", "Garden", "Parking"].includes(label) ? "area" : "point");
            }}>{label}</Button>
        ))}
      </div>
      <div className="flex gap-1">
        {(["point", "line", "area"] as const).map((kind) => <Button key={kind} type="button" size="sm"
          disabled={placing} variant={shape === kind ? "default" : "outline"} onClick={() => onShapeChange(kind)}
          className="capitalize">{kind}</Button>)}
      </div>
      {shape === "area" && <RectangleDimensionsFields value={rectangle} onChange={onRectangleChange} />}
      {(shape === "line" || (shape === "area" && !rectangle.length && !rectangle.width)) && <label className="block text-xs">
        Site measurement ({shape === "line" ? "metres" : "sq ft"})
        <input className="mt-1 w-full rounded border bg-background p-2" type="number" step="any" min="0"
          placeholder="Optional" value={measurement} onChange={(event) => onMeasurementChange(event.target.value)} />
      </label>}
      {shape === "line" && <label className="block text-xs">
        Light spacing in metres
        <input className="mt-1 w-full rounded border bg-background p-2" type="number" step="0.5" min="0.5" max="100"
          placeholder="Optional" value={spacing} onChange={(event) => onSpacingChange(event.target.value)} />
      </label>}
      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
        Label text
        <input
          value={draftText}
          maxLength={40}
          onChange={(e) => onDraftTextChange(e.target.value)}
          placeholder="e.g. Water tank"
          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-white/10 dark:bg-slate-950"
        />
      </label>
      <Button
        type="button"
        size="sm"
        variant={placing ? "default" : "outline"}
        className="w-full"
        onClick={onTogglePlacing}
      >
        {placing ? "Cancel drawing" : shape === "point" ? "Place point" : "Start drawing"}
      </Button>
      {placing && <p className="text-xs text-slate-500">{shape === "point" ? "Click the map to place this point." : "Click the map at each corner, then finish."}</p>}
      {placing && shape !== "point" && <Button type="button" size="sm" className="w-full" onClick={onFinish}
        disabled={vertexCount < (shape === "area" ? 3 : 2)}>Finish · {vertexCount} points</Button>}
      <div className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
          Placed ({labels.length})
        </p>
        {labels.length === 0 ? (
          <p className="text-[11px] text-slate-500">No labels yet.</p>
        ) : (
          labels.map((label) => {
            const dimensions = measureSiteFeature(label);
            const lights = siteFeatureLights(label).length;
            return (
            <div
              key={label.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-2 dark:border-white/10"
            >
              <span className="min-w-0 truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                {label.text}{label.kind === "line" && label.measuredMetres ? " · " + label.measuredMetres + " m measured" : label.kind === "area" && label.measuredSquareFeet ? " · " + label.measuredSquareFeet + " sq ft measured" : dimensions.metres !== undefined ? " · " + dimensions.metres.toFixed(1) + " m" : dimensions.squareFeet !== undefined ? " · " + dimensions.squareFeet.toFixed(0) + " sq ft" : ""}{lights ? " · " + lights + " lights" : ""}
              </span>
              <button
                type="button"
                className="shrink-0 text-[10px] font-bold text-red-600 hover:underline"
                onClick={() => onRemove(label.id)}
              >
                Remove
              </button>
            </div>
          ); })
        )}
      </div>
    </div>
  );
}
