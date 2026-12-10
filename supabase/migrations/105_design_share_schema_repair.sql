-- Restore the share columns in deployments that used the versioning migrations
-- without the earlier share schema. Keep share tokens on their issued revision.
ALTER TABLE public.project_panel_layouts ADD COLUMN IF NOT EXISTS share_token uuid;
CREATE UNIQUE INDEX IF NOT EXISTS project_panel_layouts_share_token_idx
  ON public.project_panel_layouts (share_token) WHERE share_token IS NOT NULL;

ALTER TABLE public.project_site_layouts ADD COLUMN IF NOT EXISTS share_token uuid;
CREATE UNIQUE INDEX IF NOT EXISTS project_site_layouts_share_token_idx
  ON public.project_site_layouts (share_token) WHERE share_token IS NOT NULL;
