-- Review candidate: promote the exact bytes from the isolated CLI rehearsal.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE public.accounts ADD COLUMN aggregate_revision uuid NOT NULL DEFAULT gen_random_uuid();

CREATE FUNCTION crm_internal.advance_account_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 NEW.aggregate_revision := gen_random_uuid();
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.advance_account_revision() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.advance_account_revision() TO service_role;
CREATE TRIGGER crm_account_revision BEFORE UPDATE ON public.accounts
FOR EACH ROW EXECUTE FUNCTION crm_internal.advance_account_revision();

CREATE FUNCTION crm_internal.advance_account_child_revision()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE old_id uuid; old_org uuid; new_id uuid; new_org uuid; parent record;
BEGIN
 IF TG_OP <> 'INSERT' THEN old_id := OLD.account_id; old_org := OLD.organization_id; END IF;
 IF TG_OP <> 'DELETE' THEN new_id := NEW.account_id; new_org := NEW.organization_id; END IF;
 -- Cooperating mutation RPCs lock the parent before its children. A legacy
 -- writer conflicting with those locks may be aborted, never silently lost.
 FOR parent IN SELECT DISTINCT v.id,v.org FROM (VALUES (old_id,old_org),(new_id,new_org)) v(id,org)
   WHERE v.id IS NOT NULL AND v.org IS NOT NULL ORDER BY v.org,v.id LOOP
   UPDATE public.accounts SET aggregate_revision=gen_random_uuid()
    WHERE id=parent.id AND organization_id=parent.org;
 END LOOP;
 RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.advance_account_child_revision() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.advance_account_child_revision() TO service_role;
CREATE TRIGGER crm_account_contact_revision AFTER INSERT OR UPDATE OR DELETE ON public.account_contacts
FOR EACH ROW EXECUTE FUNCTION crm_internal.advance_account_child_revision();
CREATE TRIGGER crm_account_branch_revision AFTER INSERT OR UPDATE OR DELETE ON public.account_branches
FOR EACH ROW EXECUTE FUNCTION crm_internal.advance_account_child_revision();

CREATE FUNCTION public.crm_save_account_revisioned(
 p_org uuid,p_actor uuid,p_mode text,p_id uuid,p_expected_revision uuid,
 p_account jsonb,p_contacts jsonb,p_branches jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_revision uuid; v_tax text; v_result jsonb; v_account jsonb;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor','support']);
 IF p_mode IS NULL OR p_mode NOT IN ('create','update','import')
 OR (p_mode='update' AND (p_id IS NULL OR p_expected_revision IS NULL))
 OR (p_mode<>'update' AND (p_id IS NOT NULL OR p_expected_revision IS NOT NULL))
 OR jsonb_typeof(p_account) IS DISTINCT FROM 'object' OR pg_column_size(p_account)>100000
 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ACCOUNT_INPUT_INVALID'; END IF;
 IF p_mode='update' THEN
   -- Preserve original CNPJ -> parent -> children lock order.
   v_tax := regexp_replace(coalesce(p_account->>'cnpj',''),'[^0-9]','','g');
   IF v_tax<>'' THEN
     IF length(v_tax) NOT IN (11,14) THEN RAISE EXCEPTION 'CRM_ACCOUNT_INPUT_INVALID'; END IF;
     PERFORM pg_advisory_xact_lock(hashtextextended('crm:cnpj:'||p_org::text||':'||v_tax,0));
   END IF;
   SELECT aggregate_revision INTO v_revision FROM public.accounts
     WHERE id=p_id AND organization_id=p_org FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_ACCOUNT_DENIED'; END IF;
   IF v_revision IS DISTINCT FROM p_expected_revision THEN
     RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='CRM_ACCOUNT_STALE';
   END IF;
 END IF;
 -- Delegate all existing validation, references, identity and rollback semantics.
 v_result := public.crm_save_account_atomic(p_org,p_actor,p_mode,p_id,p_account,p_contacts,p_branches);
 IF v_result->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'CRM_ACCOUNT_WRITE_UNCONFIRMED'; END IF;
 SELECT to_jsonb(a) INTO v_account FROM public.accounts a
 WHERE a.id=(v_result->>'id')::uuid AND a.organization_id=p_org;
 IF NOT FOUND OR v_account->>'aggregate_revision' IS NULL
 OR (p_mode='update' AND (v_account->>'aggregate_revision')::uuid IS NOT DISTINCT FROM p_expected_revision)
 THEN RAISE EXCEPTION 'CRM_ACCOUNT_WRITE_UNCONFIRMED'; END IF;
 RETURN v_result||jsonb_build_object('account',v_account);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_save_account_revisioned(uuid,uuid,text,uuid,uuid,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_save_account_revisioned(uuid,uuid,text,uuid,uuid,jsonb,jsonb,jsonb) TO service_role;

-- RLS does not constrain TRUNCATE. Preserve SELECT and service_role access.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.audit_logs FROM PUBLIC,anon,authenticated;
DO $$
DECLARE r text; p text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
   FOREACH p IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
     IF has_table_privilege(r,'public.audit_logs',p) THEN RAISE EXCEPTION 'CRM_AUDIT_WRITE_GRANT_REMAINS'; END IF;
   END LOOP;
 END LOOP;
 IF NOT has_table_privilege('service_role','public.audit_logs','INSERT') THEN RAISE EXCEPTION 'CRM_AUDIT_SERVICE_GRANT_MISSING'; END IF;
END;
$$;
COMMIT;
