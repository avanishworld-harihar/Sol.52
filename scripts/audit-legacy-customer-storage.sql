-- Read-only inventory before migrating the legacy customer-files bucket.
-- Returns aggregate counts only. Running it does not change files or links.
BEGIN READ ONLY;

SELECT id AS bucket, public AS allows_public_reads
FROM storage.buckets
WHERE id IN ('customer-files', 'customer-files-private');

SELECT storage_bucket,
       count(*) AS active_asset_rows,
       count(*) FILTER (WHERE storage_path LIKE 'http%') AS absolute_url_rows,
       count(*) FILTER (
         WHERE storage_path LIKE '%/storage/v1/object/public/customer-files/%'
       ) AS legacy_public_url_rows
FROM public.customer_assets
WHERE archived_at IS NULL
GROUP BY storage_bucket
ORDER BY storage_bucket;

SELECT count(*) AS proposal_payloads_with_legacy_bucket_reference
FROM public.proposals
WHERE ppt_input::text LIKE '%/storage/v1/object/public/customer-files/%';

ROLLBACK;
