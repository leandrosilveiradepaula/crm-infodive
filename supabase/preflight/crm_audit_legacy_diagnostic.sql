-- Operator-only, read-only aggregate diagnostic; never infer historical
-- membership from a present-day profile or from there being one organization.
-- No record IDs, names, IPs, or contents leave the database.
WITH classified AS (
 SELECT l.category,l.action,
 CASE WHEN l.details ~ '^Updated record ID: [0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
 THEN substring(l.details from 20)::uuid END AS subject_id
 FROM public.audit_logs l WHERE l.organization_id IS NULL
)
SELECT count(*) AS unassigned_total,
 count(*) FILTER (WHERE c.category='auth' AND c.action='profiles Updated' AND c.subject_id IS NOT NULL AND p.id IS NOT NULL AND p.organization_id IS NOT NULL) AS current_profile_link_not_historical_proof,
 count(*) FILTER (WHERE c.category='auth' AND c.action='profiles Updated' AND c.subject_id IS NOT NULL AND p.id IS NOT NULL AND p.organization_id IS NULL) AS current_profile_unassigned,
 count(*) FILTER (WHERE c.category='auth' AND c.action='profiles Updated' AND c.subject_id IS NOT NULL AND p.id IS NULL) AS current_profile_missing,
 count(*) FILTER (WHERE NOT (c.category IS NOT DISTINCT FROM 'auth' AND c.action='profiles Updated' AND c.subject_id IS NOT NULL)) AS no_supported_subject_identity,
 0 AS automatically_approved_for_reassignment
FROM classified c LEFT JOIN public.profiles p ON p.id=c.subject_id;
