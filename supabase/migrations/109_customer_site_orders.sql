BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS operational_site_key text;

ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_lead_id_key;
DROP INDEX IF EXISTS public.projects_lead_id_key;
DROP INDEX IF EXISTS public.projects_one_operational_per_lead_idx;
CREATE UNIQUE INDEX projects_one_operational_per_lead_idx ON public.projects (lead_id)
  WHERE lead_id IS NOT NULL AND record_type = 'operational'
    AND archived_at IS NULL AND operational_site_key IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS projects_one_operational_per_site_idx
  ON public.projects (lead_id, operational_site_key)
  WHERE lead_id IS NOT NULL AND record_type = 'operational'
    AND archived_at IS NULL AND operational_site_key IS NOT NULL;


CREATE OR REPLACE FUNCTION public.accept_project_site_order(
  p_proposal uuid, p_lead uuid, p_org uuid, p_capacity text,
  p_amount numeric, p_design jsonb, p_site text, p_new_site boolean, p_survey_tasks jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_lead public.leads;
  v_project public.projects;
  v_order jsonb;
  v_site_key text := nullif(lower(regexp_replace(btrim(p_site), '[[:space:]]+', ' ', 'g')), '');
BEGIN
  SELECT * INTO v_lead FROM public.leads
    WHERE id = p_lead AND (organization_id = p_org OR organization_id IS NULL) FOR UPDATE;
  IF NOT FOUND OR p_org IS NULL THEN RAISE EXCEPTION 'Customer is unavailable for this order.'; END IF;
  PERFORM 1 FROM public.proposals WHERE id = p_proposal AND lead_id = p_lead
    AND (organization_id = p_org OR organization_id IS NULL) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposal is unavailable for this customer.'; END IF;

  IF p_design IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.project_panel_layouts layout
    JOIN public.projects design ON design.id = layout.project_id
    WHERE layout.id::text = p_design->>'panelLayoutId'
      AND design.id::text = p_design->>'projectId'
      AND design.organization_id = p_org
      AND (design.lead_id = p_lead OR design.design_customer_id = p_lead)
  ) THEN RAISE EXCEPTION 'The selected design revision is unavailable for this customer.'; END IF;

  -- Repeated approval always resolves to the original project, including after archiving.
  SELECT * INTO v_project FROM public.projects
    WHERE lead_id = p_lead AND organization_id = p_org
      AND accepted_order->>'proposal_id' = p_proposal::text
    ORDER BY created_at LIMIT 1;
  IF FOUND THEN RETURN v_project.id; END IF;

  IF p_new_site THEN
    IF v_site_key IS NULL THEN RAISE EXCEPTION 'Enter a distinct site address for this project.'; END IF;
  ELSE
    SELECT * INTO v_project FROM public.projects
      WHERE lead_id = p_lead AND organization_id = p_org AND archived_at IS NULL AND operational_site_key IS NULL
      ORDER BY (record_type = 'operational') DESC, created_at DESC LIMIT 1 FOR UPDATE;
    IF v_project.accepted_order IS NOT NULL THEN
      RAISE EXCEPTION 'This project already has an accepted proposal. Choose a separate site only for a different installation.';
    END IF;
    IF v_project.current_stage = 'completed' THEN RAISE EXCEPTION 'This project is already completed.'; END IF;
  END IF;
  IF v_site_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.projects
    WHERE lead_id = p_lead AND organization_id = p_org AND record_type = 'operational'
      AND id IS DISTINCT FROM v_project.id
      AND (operational_site_key = v_site_key OR
        lower(regexp_replace(btrim(coalesce(accepted_order->>'site', site_address)), '[[:space:]]+', ' ', 'g')) = v_site_key)
  ) THEN RAISE EXCEPTION 'This customer already has a project for this site.'; END IF;

  v_order := jsonb_build_object('proposal_id',p_proposal,'design',p_design,'site',p_site,
    'capacity',p_capacity,'amount_inr',p_amount,'accepted_at',now());

  IF v_project.id IS NULL THEN
    INSERT INTO public.projects (lead_id, organization_id, official_name, customer_name, record_type,
      project_origin, dashboard_visible, current_stage, stage_status, status, capacity_kw,
      contract_amount_inr, next_action, accepted_order, assigned_to_user_id, site_address, operational_site_key)
    VALUES (p_lead, p_org, v_lead.name, v_lead.name, 'operational',
      'crm_won', true, 'survey', 'in_progress', 'pending', p_capacity,
      p_amount, 'Review site survey', v_order, v_lead.assigned_to_user_id, p_site, CASE WHEN p_new_site THEN v_site_key END)
    RETURNING * INTO v_project;
  ELSE
    UPDATE public.projects SET accepted_order = v_order, record_type = 'operational',
      dashboard_visible = true, capacity_kw = coalesce(p_capacity,capacity_kw),
      contract_amount_inr = coalesce(p_amount,contract_amount_inr),
      site_address = coalesce(site_address,p_site), updated_at = now()
    WHERE id = v_project.id;
  END IF;
  IF v_project.current_stage = 'survey' AND NOT EXISTS (
    SELECT 1 FROM public.project_tasks WHERE project_id = v_project.id AND stage = 'survey'
  ) THEN
    INSERT INTO public.project_tasks (project_id, organization_id, stage, title, description, is_blocking, sort_order, status, is_template)
    SELECT v_project.id, p_org, 'survey', task.title, task.description, task.is_blocking, task.sort_order, 'pending', true
    FROM jsonb_to_recordset(p_survey_tasks) AS task(title text, description text, is_blocking boolean, sort_order integer);
  END IF;
  UPDATE public.leads SET status = 'won' WHERE id = p_lead;
  UPDATE public.proposals SET proposal_status = 'approved' WHERE id = p_proposal;
  RETURN v_project.id;
END;
$$;
REVOKE ALL ON FUNCTION public.accept_project_site_order(uuid,uuid,uuid,text,numeric,jsonb,text,boolean,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_project_site_order(uuid,uuid,uuid,text,numeric,jsonb,text,boolean,jsonb) TO service_role;
COMMIT;
