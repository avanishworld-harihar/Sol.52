/** Resolve a magnified-map pointer release without treating a drag as a click. */
export function opticalReleaseAction(input: {
  cancelled: boolean;
  placingPoint: boolean;
  moved: boolean;
  panelHit: boolean;
  roofCorner: boolean;
  clearOnUp: boolean;
}): "place" | "move_corner" | "none" | "clear_selection" | "map_click" {
  if (input.cancelled) return "none";
  if (input.roofCorner) return input.moved ? "move_corner" : "none";
  if (input.placingPoint) return "place";
  if (input.panelHit || input.moved) return "none";
  return input.clearOnUp ? "clear_selection" : "map_click";
}
