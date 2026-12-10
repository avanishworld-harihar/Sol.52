BEGIN;
ALTER TABLE public.project_assets DROP CONSTRAINT project_assets_category_chk;
ALTER TABLE public.project_assets ADD CONSTRAINT project_assets_category_chk CHECK (
  category IN ('aadhaar', 'pan', 'agreement', 'advance_receipt', 'sld', 'net_metering', 'installation_photo', 'other')
);
COMMIT;
