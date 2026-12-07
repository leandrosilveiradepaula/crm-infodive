-- Candidate: generate the version with the pinned CLI in isolated QA.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- Match the existing admin-only application authorization at the database boundary.
REVOKE ALL PRIVILEGES ON TABLE public.audit_logs FROM PUBLIC,anon,authenticated;
DO $$
DECLARE col record; r text; p text;
BEGIN
 FOR col IN SELECT attname FROM pg_attribute WHERE attrelid='public.audit_logs'::regclass AND attnum>0 AND NOT attisdropped LOOP
   EXECUTE format('REVOKE ALL PRIVILEGES (%I) ON TABLE public.audit_logs FROM PUBLIC,anon,authenticated',col.attname);
 END LOOP;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
     IF has_table_privilege(r,'public.audit_logs',p) THEN RAISE EXCEPTION 'CRM_AUDIT_DIRECT_GRANT_REMAINS'; END IF;
   END LOOP;
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
     IF has_any_column_privilege(r,'public.audit_logs',p) THEN RAISE EXCEPTION 'CRM_AUDIT_COLUMN_GRANT_REMAINS'; END IF;
   END LOOP;
 END LOOP;
 IF NOT has_table_privilege('service_role','public.audit_logs','SELECT') OR NOT has_table_privilege('service_role','public.audit_logs','INSERT') THEN RAISE EXCEPTION 'CRM_AUDIT_SERVICE_GRANT_MISSING'; END IF;
END;
$$;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view logs of their organization" ON public.audit_logs;
DROP POLICY IF EXISTS "System can insert logs" ON public.audit_logs;
DROP POLICY IF EXISTS crm_verified_tenant_boundary ON public.audit_logs;
CREATE INDEX IF NOT EXISTS crm_audit_history_org_time_id_idx ON public.audit_logs(organization_id, (coalesce(created_at,'-infinity'::timestamptz)) DESC, id DESC);

CREATE OR REPLACE FUNCTION public.crm_read_audit_history(p_org uuid,p_actor uuid,p_period text,p_category text,p_search text,p_as_of timestamptz,p_before_at timestamptz,p_before_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $audit$
DECLARE v_as_of timestamptz; v_since timestamptz; v_items jsonb; v_more boolean;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin']);
 v_as_of:=coalesce(p_as_of,statement_timestamp());
 IF p_period IS NULL OR p_period NOT IN ('7','30','90','all') OR p_category IS NULL OR p_category NOT IN ('all','auth','system','security','lead','deal','other')
 OR p_search IS NULL OR char_length(p_search)>120 OR p_search ~ '[[:cntrl:]]'
 OR NOT isfinite(v_as_of) OR v_as_of>statement_timestamp()
 OR (p_before_at IS NOT NULL AND (p_before_id IS NULL OR NOT isfinite(p_before_at) OR p_before_at>v_as_of))
 OR (p_before_id IS NOT NULL AND (p_as_of IS NULL OR (p_before_at IS NULL AND p_period<>'all')))
 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_AUDIT_FILTER_INVALID'; END IF;
 v_since:=CASE p_period WHEN '7' THEN v_as_of-interval '7 days' WHEN '30' THEN v_as_of-interval '30 days' WHEN '90' THEN v_as_of-interval '90 days' ELSE NULL END;
 WITH page AS MATERIALIZED (
   SELECT id,organization_id,user_name,action,details,category,created_at,
     CASE WHEN btrim(coalesce(ip_address,'')) IN ('','0.0.0.0') THEN NULL ELSE ip_address END AS ip_address
   FROM public.audit_logs a WHERE a.organization_id=p_org
     AND (a.created_at<=v_as_of OR (v_since IS NULL AND a.created_at IS NULL))
     AND (v_since IS NULL OR a.created_at>=v_since)
     AND (p_category='all' OR (p_category='other' AND (a.category IS NULL OR a.category NOT IN ('auth','system','security','lead','deal'))) OR (p_category<>'other' AND a.category=p_category))
     AND (p_search='' OR strpos(lower(a.user_name),lower(p_search))>0 OR strpos(lower(a.action),lower(p_search))>0)
     AND (p_before_id IS NULL OR (coalesce(a.created_at,'-infinity'::timestamptz),a.id)<(coalesce(p_before_at,'-infinity'::timestamptz),p_before_id))
   ORDER BY coalesce(a.created_at,'-infinity'::timestamptz) DESC,a.id DESC LIMIT 51
 ), visible AS (SELECT * FROM page ORDER BY coalesce(created_at,'-infinity'::timestamptz) DESC,id DESC LIMIT 50)
 SELECT coalesce(jsonb_agg(to_jsonb(visible) ORDER BY coalesce(created_at,'-infinity'::timestamptz) DESC,id DESC),'[]'::jsonb),(SELECT count(*)>50 FROM page) INTO v_items,v_more FROM visible;
 RETURN jsonb_build_object('success',true,'organization_id',p_org,'as_of',v_as_of,'items',v_items,'has_more',v_more);
END;
$audit$;
REVOKE ALL ON FUNCTION public.crm_read_audit_history(uuid,uuid,text,text,text,timestamptz,timestamptz,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_read_audit_history(uuid,uuid,text,text,text,timestamptz,timestamptz,uuid) TO service_role;
COMMIT;
