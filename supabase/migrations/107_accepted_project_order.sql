BEGIN;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS accepted_order jsonb;

CREATE OR REPLACE FUNCTION public.accept_project_order(
  p_proposal uuid, p_lead uuid, p_org uuid, p_capacity text,
  p_amount numeric, p_design jsonb, p_site text
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_lead public.leads;
  v_project public.projects;
  v_order jsonb;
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

  SELECT * INTO v_project FROM public.projects
    WHERE lead_id = p_lead AND organization_id = p_org AND archived_at IS NULL
    ORDER BY (record_type = 'operational') DESC, created_at DESC LIMIT 1 FOR UPDATE;
  IF v_project.accepted_order IS NOT NULL THEN
    IF v_project.accepted_order->>'proposal_id' = p_proposal::text THEN RETURN v_project.id; END IF;
    RAISE EXCEPTION 'This project already has an accepted proposal.';
  END IF;
  IF v_project.current_stage = 'completed' THEN RAISE EXCEPTION 'This project is already completed.'; END IF;
  v_order := jsonb_build_object('proposal_id',p_proposal,'design',p_design,'site',p_site,
    'capacity',p_capacity,'amount_inr',p_amount,'accepted_at',now());

  IF v_project.id IS NULL THEN
    INSERT INTO public.projects (lead_id, organization_id, official_name, customer_name, record_type,
      project_origin, dashboard_visible, current_stage, stage_status, status, capacity_kw,
      contract_amount_inr, next_action, accepted_order, assigned_to_user_id)
    VALUES (p_lead, p_org, v_lead.name, v_lead.name, 'operational',
      'crm_won', true, 'survey', 'in_progress', 'pending', p_capacity,
      p_amount, 'Review site survey', v_order, v_lead.assigned_to_user_id)
    RETURNING * INTO v_project;
  ELSE
    UPDATE public.projects SET accepted_order = v_order, record_type = 'operational',
      dashboard_visible = true, capacity_kw = coalesce(p_capacity,capacity_kw),
      contract_amount_inr = coalesce(p_amount,contract_amount_inr), updated_at = now()
    WHERE id = v_project.id;
  END IF;
  UPDATE public.leads SET status = 'won' WHERE id = p_lead;
  UPDATE public.proposals SET proposal_status = 'approved' WHERE id = p_proposal;
  RETURN v_project.id;
END;
$$;
REVOKE ALL ON FUNCTION public.accept_project_order(uuid,uuid,uuid,text,numeric,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_project_order(uuid,uuid,uuid,text,numeric,jsonb,text) TO service_role;
COMMIT;
