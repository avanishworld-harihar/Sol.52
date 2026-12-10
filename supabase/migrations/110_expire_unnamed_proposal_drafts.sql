BEGIN;

-- Older installations may have proposals without the sales status from migration 021.
ALTER TABLE public.proposals
  ADD COLUMN IF NOT EXISTS proposal_status text NOT NULL DEFAULT 'draft';

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE INDEX IF NOT EXISTS proposals_unnamed_draft_age_idx
  ON public.proposals (generated_at)
  WHERE coalesce(proposal_status, 'draft') = 'draft'
    AND lead_id IS NULL
    AND nullif(btrim(customer_id), '') IS NULL
    AND coalesce(view_count, 0) = 0
    AND last_viewed_at IS NULL
    AND lower(regexp_replace(coalesce(customer_name, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'))
        IN ('', 'customer', 'new customer', '—', '-');

-- Remove expired rows at the source so every proposal surface sees the same records.
DO $schedule$
DECLARE
  cleanup_sql text := $cleanup$
    DELETE FROM public.proposals AS proposal
    WHERE proposal.generated_at <= now() - interval '24 hours'
      AND coalesce(proposal.proposal_status, 'draft') = 'draft'
      AND proposal.lead_id IS NULL
      AND nullif(btrim(proposal.customer_id), '') IS NULL
      AND to_jsonb(proposal)->>'accepted_snapshot_id' IS NULL
      AND coalesce(proposal.view_count, 0) = 0
      AND proposal.last_viewed_at IS NULL
      AND lower(regexp_replace(coalesce(proposal.customer_name, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'))
          IN ('', 'customer', 'new customer', '—', '-')
      AND NOT EXISTS (
        SELECT 1 FROM public.projects AS project
        WHERE project.accepted_order->>'proposal_id' = proposal.id::text
      )
  $cleanup$;
BEGIN
  -- An older schema may have saved commercial history even without a status column.
  IF to_regclass('public.quotations') IS NOT NULL THEN
    cleanup_sql := cleanup_sql || $guard$
      AND NOT EXISTS (
        SELECT 1 FROM public.quotations AS quotation WHERE quotation.proposal_id = proposal.id
      )
    $guard$;
  END IF;
  IF to_regclass('public.proposal_pricing_snapshots') IS NOT NULL THEN
    cleanup_sql := cleanup_sql || $guard$
      AND NOT EXISTS (
        SELECT 1 FROM public.proposal_pricing_snapshots AS snapshot
        WHERE snapshot.proposal_id = proposal.id
          AND (snapshot.is_accepted OR snapshot.triggered_by IN ('sent', 'approved', 'revised'))
      )
    $guard$;
  END IF;
  IF to_regclass('public.proposal_approval_events') IS NOT NULL THEN
    cleanup_sql := cleanup_sql || $guard$
      AND NOT EXISTS (
        SELECT 1 FROM public.proposal_approval_events AS event
        WHERE event.proposal_id = proposal.id
          AND (event.event_type IN ('project_created', 'approval_requested', 'approval_granted', 'approval_rejected')
            OR (event.event_type = 'status_changed'
              AND coalesce(event.payload->>'to_status', '') IN ('sent', 'viewed', 'negotiation', 'approved')))
      )
    $guard$;
  END IF;
  -- Parse and plan against this schema now. EXPLAIN without ANALYZE does not delete rows.
  EXECUTE 'EXPLAIN ' || cleanup_sql;
  PERFORM cron.schedule('expire-unnamed-proposal-drafts', '* * * * *', cleanup_sql);
END
$schedule$;

COMMIT;
