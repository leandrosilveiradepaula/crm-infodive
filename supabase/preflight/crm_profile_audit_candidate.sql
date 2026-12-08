-- Candidate: generate the canonical version with the isolated, pinned CLI.
-- Preserve historical rows; prevent new unscoped writes to the tenant audit.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
LOCK TABLE public.profiles IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.audit_logs IN ACCESS EXCLUSIVE MODE;

-- Refuse to replace an unexpected trigger or silently remove another consumer.
DO $gate$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.profiles'::regclass
   AND tgname='audit_profiles_changes' AND NOT tgisinternal
   AND tgfoid IS DISTINCT FROM to_regprocedure('public.log_activity()'))
 THEN RAISE EXCEPTION 'CRM_PROFILE_AUDIT_TRIGGER_UNEXPECTED'; END IF;
END
$gate$;

-- NOT VALID deliberately preserves pre-existing NULL organization_id rows.
-- PostgreSQL enforces this check on subsequent INSERT/UPDATE operations.
ALTER TABLE public.audit_logs ADD CONSTRAINT crm_audit_new_org_required
 CHECK (organization_id IS NOT NULL) NOT VALID;

-- No tenant owns pre-enrollment or ambiguous cross-tenant transitions.
-- Retain only minimal facts in an operator-only ledger, never in tenant views.
CREATE TABLE crm_internal.profile_audit_unscoped (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subject_id uuid NOT NULL,
 event_type text NOT NULL CHECK (event_type IN ('insert_unassigned','update_unassigned','membership_changed')),
 before_org uuid,
 after_org uuid,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (
  (event_type='insert_unassigned' AND before_org IS NULL AND after_org IS NULL)
  OR (event_type='update_unassigned' AND before_org IS NULL AND after_org IS NULL)
  OR (event_type='membership_changed' AND before_org IS NOT NULL AND before_org IS DISTINCT FROM after_org)
 )
);
ALTER TABLE crm_internal.profile_audit_unscoped ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE crm_internal.profile_audit_unscoped FROM PUBLIC,anon,authenticated,service_role;

-- A trigger-only definer is necessary because callers must not receive direct
-- INSERT privileges on either protected ledger. Private schema, fixed relation,
-- empty search_path, no dynamic SQL, no payload or caller-supplied tenant.
CREATE FUNCTION crm_internal.log_profile_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $profile_audit$
DECLARE v_org uuid; v_before uuid; v_actor uuid; v_actor_label text:='System/Unknown';
 v_event text; v_receipt uuid;
BEGIN
 IF TG_TABLE_SCHEMA<>'public' OR TG_TABLE_NAME<>'profiles' OR TG_WHEN<>'AFTER'
    OR TG_LEVEL<>'ROW' OR TG_OP NOT IN ('INSERT','UPDATE')
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_PROFILE_AUDIT_TRIGGER_ONLY'; END IF;
 v_org:=NEW.organization_id;
 IF TG_OP='UPDATE' THEN v_before:=OLD.organization_id; END IF;

 -- A move away from an existing organization is never attributed to either
 -- tenant without separately proven authorization and historical membership.
 IF v_before IS NOT NULL AND v_before IS DISTINCT FROM v_org THEN
   v_event:='membership_changed';
 ELSIF v_org IS NULL THEN
   v_event:=CASE TG_OP WHEN 'INSERT' THEN 'insert_unassigned' ELSE 'update_unassigned' END;
 END IF;
 IF v_event IS NOT NULL THEN
   INSERT INTO crm_internal.profile_audit_unscoped(subject_id,event_type,before_org,after_org)
     VALUES(NEW.id,v_event,v_before,v_org) RETURNING id INTO v_receipt;
 ELSE
   -- auth.uid() is only an actor candidate. Confirm an active profile in the
   -- same organization; never substitute the subject for an unknown actor.
   v_actor:=auth.uid();
   IF v_actor IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles p
      WHERE p.id=v_actor AND p.organization_id=v_org AND p.status='active')
   THEN v_actor_label:=v_actor::text; END IF;
   INSERT INTO public.audit_logs(organization_id,user_name,action,details,category,ip_address)
     VALUES(v_org,v_actor_label,CASE TG_OP WHEN 'INSERT' THEN 'profiles Created' ELSE 'profiles Updated' END,
       'target='||NEW.id::text,'auth',NULL) RETURNING id INTO v_receipt;
 END IF;
 IF v_receipt IS NULL THEN RAISE EXCEPTION 'CRM_PROFILE_AUDIT_UNCONFIRMED'; END IF;
 RETURN NULL;
END
$profile_audit$;
REVOKE ALL ON FUNCTION crm_internal.log_profile_activity() FROM PUBLIC,anon,authenticated,service_role;

DROP TRIGGER IF EXISTS audit_profiles_changes ON public.profiles;
-- RESTRICT is intentional: any remaining dependency aborts the migration.
DROP FUNCTION IF EXISTS public.log_activity();
CREATE TRIGGER audit_profiles_changes AFTER INSERT OR UPDATE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION crm_internal.log_profile_activity();

DO $acl$
DECLARE r text; p text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_function_privilege(r,'crm_internal.log_profile_activity()','EXECUTE')
   THEN RAISE EXCEPTION 'CRM_PROFILE_AUDIT_TRIGGER_EXECUTE_REMAINS'; END IF;
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
     IF has_table_privilege(r,'crm_internal.profile_audit_unscoped',p)
     THEN RAISE EXCEPTION 'CRM_PROFILE_AUDIT_PRIVATE_TABLE_GRANT'; END IF;
   END LOOP;
   FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
     IF has_any_column_privilege(r,'crm_internal.profile_audit_unscoped',p)
     THEN RAISE EXCEPTION 'CRM_PROFILE_AUDIT_PRIVATE_COLUMN_GRANT'; END IF;
   END LOOP;
 END LOOP;
 IF NOT has_table_privilege('service_role','public.audit_logs','INSERT')
 OR NOT has_table_privilege('service_role','public.audit_logs','SELECT')
 THEN RAISE EXCEPTION 'CRM_PROFILE_AUDIT_SERVICE_GRANTS_MISSING'; END IF;
END
$acl$;
COMMIT;
