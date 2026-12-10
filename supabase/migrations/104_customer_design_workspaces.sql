-- Keep draft site alternatives out of the one-project-per-lead CRM pipeline.
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS design_customer_id uuid,
  ADD COLUMN IF NOT EXISTS design_workspace_name text;

CREATE UNIQUE INDEX IF NOT EXISTS project_design_workspace_name_idx
  ON public.projects (design_customer_id, lower(design_workspace_name))
  WHERE design_customer_id IS NOT NULL AND archived_at IS NULL;
