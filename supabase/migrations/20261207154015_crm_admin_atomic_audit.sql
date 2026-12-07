-- Candidate only: rehearse in disposable PostgreSQL and generate version via CLI before release.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE OR REPLACE FUNCTION public.crm_update_admin_profile_atomic(p_org uuid,p_actor uuid,p_target uuid,p_operation text,p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_written uuid; v_roles text[]; v_field text; v_audit uuid;
BEGIN
    PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin']);
    IF p_operation IS NULL OR p_operation NOT IN ('users.update','users.update_role')
       OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch='{}'::jsonb
       OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) k WHERE k NOT IN ('full_name','phone','email','role','roles'))
       OR (p_operation='users.update_role' AND (NOT (p_patch ? 'role') OR p_patch- 'role' <> '{}'::jsonb)) THEN
        RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ADMIN_PROFILE_INVALID';
    END IF;
    FOREACH v_field IN ARRAY ARRAY['full_name','phone','email'] LOOP
        IF p_patch ? v_field AND (jsonb_typeof(p_patch->v_field) NOT IN ('string','null') OR
           length(p_patch->>v_field)>CASE v_field WHEN 'full_name' THEN 160 WHEN 'phone' THEN 60 ELSE 254 END) THEN
            RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ADMIN_PROFILE_INVALID';
        END IF;
    END LOOP;
    IF p_patch ? 'role' AND (jsonb_typeof(p_patch->'role') IS DISTINCT FROM 'string' OR
       p_patch->>'role' NOT IN ('admin','manager','vendedor','support')) THEN
        RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ADMIN_PROFILE_INVALID';
    END IF;
    IF p_patch ? 'roles' THEN
        IF jsonb_typeof(p_patch->'roles') IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ADMIN_PROFILE_INVALID';
        END IF;
        IF jsonb_array_length(p_patch->'roles') NOT BETWEEN 1 AND 4 OR EXISTS(
            SELECT 1 FROM jsonb_array_elements(p_patch->'roles') e WHERE jsonb_typeof(e) IS DISTINCT FROM 'string'
            OR e#>>'{}' NOT IN ('admin','manager','vendedor','support')) THEN
            RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ADMIN_PROFILE_INVALID';
        END IF;
        SELECT array_agg(value ORDER BY ordinality) INTO v_roles FROM jsonb_array_elements_text(p_patch->'roles') WITH ORDINALITY;
        IF cardinality(v_roles)<>(SELECT count(DISTINCT v) FROM unnest(v_roles) v) OR (p_patch->>'role') IS DISTINCT FROM v_roles[1] THEN
            RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ADMIN_PROFILE_INVALID';
        END IF;
    END IF;
    UPDATE public.profiles SET
        full_name=CASE WHEN p_patch ? 'full_name' THEN p_patch->>'full_name' ELSE full_name END,
        phone=CASE WHEN p_patch ? 'phone' THEN p_patch->>'phone' ELSE phone END,
        email=CASE WHEN p_patch ? 'email' THEN p_patch->>'email' ELSE email END,
        role=CASE WHEN p_patch ? 'role' THEN p_patch->>'role' ELSE role END,
        roles=CASE WHEN p_patch ? 'roles' THEN v_roles ELSE roles END,
        updated_at=clock_timestamp()
    WHERE id=p_target AND organization_id=p_org RETURNING id INTO v_written;
    IF v_written IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_ADMIN_TARGET_DENIED'; END IF;
    INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
      VALUES(p_actor::text,p_org,'admin.'||p_operation||'.committed','security','target='||v_written::text) RETURNING id INTO v_audit;
    IF v_audit IS NULL THEN RAISE EXCEPTION 'CRM_ADMIN_AUDIT_UNCONFIRMED'; END IF;
    RETURN jsonb_build_object('success',true,'id',v_written,'organization_id',p_org);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_update_admin_profile_atomic(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_update_admin_profile_atomic(uuid,uuid,uuid,text,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_save_organization_settings_atomic(p_org uuid,p_actor uuid,p_settings jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_id uuid; v_audit uuid;
BEGIN
    PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin']);
    IF jsonb_typeof(p_settings) IS DISTINCT FROM 'object' OR octet_length(p_settings::text)>4194304 THEN
        RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_ORGANIZATION_SETTINGS_INVALID';
    END IF;
    INSERT INTO public.app_settings(organization_id,key,value,updated_at)
      VALUES(p_org,'organization',p_settings,clock_timestamp())
      ON CONFLICT(organization_id,key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at
      RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'CRM_ORGANIZATION_SETTINGS_UNCONFIRMED'; END IF;
    INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
      VALUES(p_actor::text,p_org,'admin.organization.save.committed','security','settings='||v_id::text) RETURNING id INTO v_audit;
    IF v_audit IS NULL THEN RAISE EXCEPTION 'CRM_ADMIN_AUDIT_UNCONFIRMED'; END IF;
    RETURN jsonb_build_object('success',true,'id',v_id,'organization_id',p_org,'key','organization');
END;
$$;
REVOKE ALL ON FUNCTION public.crm_save_organization_settings_atomic(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_save_organization_settings_atomic(uuid,uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_archive_user_atomic(
 p_org uuid,p_actor uuid,p_target uuid,p_new_owner uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $crm$
DECLARE target_profile public.profiles%ROWTYPE; owner_name text; d public.deals%ROWTYPE; moved integer:=0; v_audit uuid; v_archived uuid;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin']);
 IF p_target IS NULL OR p_target=p_actor OR p_target=p_new_owner THEN
   RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_ARCHIVE_DENIED';
 END IF;
 SELECT * INTO target_profile FROM public.profiles WHERE id=p_target AND organization_id=p_org FOR UPDATE;
 IF NOT FOUND OR target_profile.status IS DISTINCT FROM 'active' THEN
   RAISE EXCEPTION 'CRM_ARCHIVE_TARGET_INVALID';
 END IF;
 IF p_new_owner IS NOT NULL THEN
   SELECT full_name INTO owner_name FROM public.profiles
     WHERE id=p_new_owner AND organization_id=p_org AND status='active'
       AND role IN ('admin','manager','vendedor') FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'CRM_DEAL_OWNER_INVALID'; END IF;
   FOR d IN SELECT * FROM public.deals WHERE organization_id=p_org AND owner_id=p_target ORDER BY id FOR UPDATE LOOP
     -- Separate statement after the row lock also observes any completed sale.
     IF d.stage NOT IN ('won','lost') AND d.won_at IS NULL AND d.lost_at IS NULL
       AND NOT EXISTS(SELECT 1 FROM public.sales_orders WHERE deal_id=d.id)
       AND NOT EXISTS(SELECT 1 FROM crm_internal.commercial_transaction_receipts
         WHERE organization_id=p_org AND operation='deal_closure' AND source_id=d.id) THEN
       UPDATE public.deals SET owner_id=p_new_owner,owner=owner_name WHERE id=d.id AND organization_id=p_org;
       IF NOT FOUND THEN RAISE EXCEPTION 'CRM_ARCHIVE_TRANSFER_UNCONFIRMED'; END IF;
       moved:=moved+1;
     END IF;
   END LOOP;
 END IF;
 UPDATE public.profiles SET status='inactive',updated_at=now() WHERE id=p_target AND organization_id=p_org RETURNING id INTO v_archived;
 IF v_archived IS DISTINCT FROM p_target THEN RAISE EXCEPTION 'CRM_ARCHIVE_UNCONFIRMED'; END IF;
 INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
   VALUES(p_actor::text,p_org,'admin.users.archive.committed','security','target='||p_target::text) RETURNING id INTO v_audit;
    IF v_audit IS NULL THEN RAISE EXCEPTION 'CRM_ADMIN_AUDIT_UNCONFIRMED'; END IF;
 RETURN jsonb_build_object('success',true,'id',p_target,'transferred',moved);
END;
$crm$;
REVOKE ALL ON FUNCTION public.crm_archive_user_atomic(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_archive_user_atomic(uuid,uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_save_pipeline_order(p_org uuid,p_actor uuid,p_expected_revision uuid,p_order jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_old jsonb; v_new jsonb; v_written jsonb; v_revision uuid := gen_random_uuid(); v_audit uuid;
BEGIN
    PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager']);
    IF NOT crm_internal.pipeline_order_valid(p_order) THEN
        RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_PIPELINE_ORDER_INVALID';
    END IF;
    v_new := jsonb_build_object('revision',v_revision,'order',p_order);
    SELECT value INTO v_old FROM public.app_settings WHERE organization_id=p_org AND key='pipeline_order_v1' FOR UPDATE;
    IF FOUND THEN
        IF NOT crm_internal.pipeline_order_valid(v_old->'order') OR coalesce(v_old->>'revision','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_PIPELINE_CONFIG_INVALID';
        END IF;
        IF (v_old->>'revision')::uuid IS DISTINCT FROM p_expected_revision THEN
            RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='CRM_PIPELINE_CONFLICT';
        END IF;
        UPDATE public.app_settings SET value=v_new,updated_at=clock_timestamp()
          WHERE organization_id=p_org AND key='pipeline_order_v1' RETURNING value INTO v_written;
    ELSE
        IF p_expected_revision IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='CRM_PIPELINE_CONFLICT'; END IF;
        INSERT INTO public.app_settings(organization_id,key,value,updated_at) VALUES(p_org,'pipeline_order_v1',v_new,clock_timestamp())
          ON CONFLICT(organization_id,key) DO NOTHING RETURNING value INTO v_written;
    END IF;
    IF v_written IS DISTINCT FROM v_new THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='CRM_PIPELINE_CONFLICT'; END IF;
    INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
      VALUES(p_actor::text,p_org,'admin.pipeline.save.committed','security','revision='||v_revision::text) RETURNING id INTO v_audit;
    IF v_audit IS NULL THEN RAISE EXCEPTION 'CRM_ADMIN_AUDIT_UNCONFIRMED'; END IF;
    RETURN jsonb_build_object('success',true,'order',v_written->'order','revision',v_written->>'revision','can_manage',true);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_save_pipeline_order(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_save_pipeline_order(uuid,uuid,uuid,jsonb) TO service_role;

COMMIT;
