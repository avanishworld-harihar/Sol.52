BEGIN;
ALTER TABLE public.project_assets
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verified_by_user_id uuid;
COMMIT;
