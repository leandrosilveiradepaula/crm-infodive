-- Review candidate only. Generate the versioned migration through the CLI in isolated CI.
-- Preserve all legacy pipeline_stages rows; store one revisioned presentation order.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE OR REPLACE FUNCTION crm_internal.pipeline_order_valid(p_order jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
    IF jsonb_typeof(p_order) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
    IF jsonb_array_length(p_order) <> 5 THEN RETURN false; END IF;
    RETURN coalesce((SELECT count(DISTINCT value)=5 AND bool_and(value IN ('qualification','proposal','negotiation','won','lost')) FROM jsonb_array_elements_text(p_order)),false);
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.pipeline_order_valid(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.pipeline_order_valid(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_read_pipeline_order(p_org uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_role text; v_value jsonb;
BEGIN
    v_role := crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor','support']);
    SELECT value INTO v_value FROM public.app_settings WHERE organization_id=p_org AND key='pipeline_order_v1';
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success',true,'order','["qualification","proposal","negotiation","won","lost"]'::jsonb,'revision',NULL,'can_manage',v_role IN ('admin','manager'));
    END IF;
    IF NOT crm_internal.pipeline_order_valid(v_value->'order') OR coalesce(v_value->>'revision','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='CRM_PIPELINE_CONFIG_INVALID';
    END IF;
    RETURN jsonb_build_object('success',true,'order',v_value->'order','revision',v_value->>'revision','can_manage',v_role IN ('admin','manager'));
END;
$$;
REVOKE ALL ON FUNCTION public.crm_read_pipeline_order(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_read_pipeline_order(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_save_pipeline_order(p_org uuid,p_actor uuid,p_expected_revision uuid,p_order jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_old jsonb; v_new jsonb; v_written jsonb; v_revision uuid := gen_random_uuid();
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
    RETURN jsonb_build_object('success',true,'order',v_written->'order','revision',v_written->>'revision','can_manage',true);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_save_pipeline_order(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_save_pipeline_order(uuid,uuid,uuid,jsonb) TO service_role;
-- Existing application callers of both tables are server-only. Retain SELECT, remove direct DML.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.app_settings,public.pipeline_stages FROM PUBLIC,anon,authenticated;
DO $$
DECLARE r text; t text; p text;
BEGIN
    FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
        FOREACH t IN ARRAY ARRAY['public.app_settings','public.pipeline_stages'] LOOP
            FOREACH p IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
                IF has_table_privilege(r,t,p) THEN
                    RAISE EXCEPTION 'CRM_PIPELINE_DIRECT_WRITE_GRANT_REMAINS';
                END IF;
            END LOOP;
        END LOOP;
    END LOOP;
END;
$$;
COMMIT;
