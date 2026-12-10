ALTER TABLE public.project_panel_layouts
  ADD COLUMN IF NOT EXISTS inverter_catalog_id text,
  ADD COLUMN IF NOT EXISTS site_engineering jsonb,
  ADD COLUMN IF NOT EXISTS map_labels jsonb,
  ADD COLUMN IF NOT EXISTS site_loads jsonb,
  ADD COLUMN IF NOT EXISTS obstruction_clearance_ft numeric,
  ADD COLUMN IF NOT EXISTS engineering_snapshot jsonb;

CREATE OR REPLACE FUNCTION public.save_studio_engineering_revision(
  p_project_id uuid, p_layout jsonb, p_engineering jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_current uuid;
  v_site_id uuid;
  v_site public.project_site_layouts;
  v_site_input jsonb;
  v_row public.project_panel_layouts;
BEGIN
  PERFORM 1 FROM public.projects WHERE id = p_project_id FOR UPDATE;
  SELECT id INTO v_current FROM public.project_panel_layouts
    WHERE project_id = p_project_id AND is_current;
  IF p_layout ? 'expected_panel_layout_id' AND
     v_current IS DISTINCT FROM (p_layout->>'expected_panel_layout_id')::uuid THEN
    RAISE EXCEPTION 'design_revision_conflict';
  END IF;

  v_site_input := p_layout->'site';
  IF v_site_input IS NOT NULL THEN
    SELECT id INTO v_site_id FROM public.project_site_layouts
      WHERE project_id = p_project_id AND is_current;
    IF p_layout ? 'expected_site_layout_id' AND
       v_site_id IS DISTINCT FROM (p_layout->>'expected_site_layout_id')::uuid THEN
      RAISE EXCEPTION 'design_revision_conflict';
    END IF;
    SELECT * INTO v_site FROM public.save_project_site_layout(
      p_project_id, NULL, (v_site_input->>'center_lat')::numeric,
      (v_site_input->>'center_lng')::numeric, v_site_input->'roof_geojson',
      (v_site_input->>'roof_azimuth_deg')::numeric, v_site_input->'obstructions_geojson',
      (v_site_input->>'roof_area_sqft')::numeric, v_site_input->>'map_snapshot_path', NULL
    );
    v_site_id := v_site.id;
  ELSE
    v_site_id := (p_layout->>'site_layout_id')::uuid;
  END IF;

  SELECT * INTO v_row FROM public.save_project_panel_layout(
    p_project_id, v_site_id, (p_layout->>'design_id')::uuid,
    p_layout->'panel_spec', p_layout->>'orientation', (p_layout->>'tilt_deg')::numeric,
    p_layout->>'mounting_type', (p_layout->>'setback_ft')::numeric,
    (p_layout->>'walkway_ft')::numeric, (p_layout->>'panel_gap_mm')::numeric,
    p_layout->'panels_geojson', (p_layout->>'panel_count')::integer,
    (p_layout->>'dc_capacity_kw')::numeric, (p_layout->>'remaining_area_sqft')::numeric,
    (p_layout->>'coverage_pct')::numeric, NULL
  );
  UPDATE public.project_panel_layouts SET
    inverter_catalog_id = p_layout->>'inverter_catalog_id',
    site_engineering = p_layout->'site_engineering',
    map_labels = p_layout->'map_labels',
    site_loads = p_layout->'site_loads',
    obstruction_clearance_ft = (p_layout->>'obstruction_clearance_ft')::numeric,
    engineering_snapshot = NULLIF(p_engineering, 'null'::jsonb)
  WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN jsonb_build_object('layout', to_jsonb(v_row), 'site', to_jsonb(v_site));
END;
$$;

REVOKE ALL ON FUNCTION public.save_studio_engineering_revision(uuid, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_studio_engineering_revision(uuid, jsonb, jsonb) TO service_role;
