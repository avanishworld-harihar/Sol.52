import { convertRectangleUnits, type RectangleDimensions } from "../core/measured-rectangle";

export function RectangleDimensionsFields({ value, onChange }: {
  value: RectangleDimensions;
  onChange: (value: RectangleDimensions) => void;
}) {
  const fieldClass = "mt-1 w-full rounded border bg-background px-2 py-1.5 text-xs";
  return (
    <details className="rounded-lg border p-2 text-xs">
      <summary className="cursor-pointer font-semibold">Rectangle dimensions</summary>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="col-span-2">
          Units
          <select className={fieldClass} value={value.unit} onChange={(event) =>
            onChange(convertRectangleUnits(value, event.target.value === "ft" ? "ft" : "m"))}>
            <option value="m">Metres (m)</option>
            <option value="ft">Feet (ft)</option>
          </select>
        </label>
        <label>
          Length ({value.unit})
          <input className={fieldClass} type="number" min="0" step="any" value={value.length}
            onChange={(event) => onChange({ ...value, length: event.target.value })} />
        </label>
        <label>
          Width ({value.unit})
          <input className={fieldClass} type="number" min="0" step="any" value={value.width}
            onChange={(event) => onChange({ ...value, width: event.target.value })} />
        </label>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Click a starting corner, a point along the length, then a point on the width side. Finish applies the dimensions.
        Leave both fields empty for freehand drawing.
      </p>
    </details>
  );
}
