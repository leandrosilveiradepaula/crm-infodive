-- REVIEW ONLY: generate the canonical version using the pinned CLI in isolated QA.
-- Preserve existing RPC signatures, permissions, registration restrictions and pricing semantics.
-- Committed audit uses fixed operation names and record IDs only, never credentials or payloads.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE OR REPLACE FUNCTION public.crm_manage_integration_registration(
 p_org uuid,p_actor uuid,p_kind text,p_mode text,p_id uuid,p_fields jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $registration$
DECLARE v_id uuid; v_status text; v_url text; v_events text[]; v_version integer; v_last timestamptz; v_action text; v_audit uuid;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin']);
 IF p_kind IS NULL OR p_mode IS NULL OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' OR pg_column_size(p_fields)>10000
 THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
 IF p_kind='integration' AND p_mode='disconnect' THEN
   IF p_id IS NULL OR jsonb_typeof(p_fields->'expected_status') IS DISTINCT FROM 'string'
     OR p_fields->>'expected_status' NOT IN ('connected','error')
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_fields) k(key) WHERE k.key<>'expected_status')
   THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
   UPDATE public.integrations SET status='disconnected'
    WHERE id=p_id AND organization_id=p_org AND status=p_fields->>'expected_status' RETURNING id,status INTO v_id,v_status;
 ELSIF p_kind='api_key' AND p_mode='revoke' THEN
   IF p_id IS NULL OR p_fields<>'{}'::jsonb THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
   UPDATE public.api_keys SET status='revoked' WHERE id=p_id AND organization_id=p_org
     AND status IN ('active','revoked') RETURNING id,status INTO v_id,v_status;
 ELSIF p_kind='webhook' AND p_mode='create_draft' THEN
   IF p_id IS NOT NULL OR jsonb_typeof(p_fields->'url') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_fields->'events') IS DISTINCT FROM 'array'
     OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_fields) k(key) WHERE k.key NOT IN ('url','events'))
   THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
   v_url:=p_fields->>'url';
   -- Draft only: URL shape validation is not an outbound network safety check.
   IF length(v_url)>2048 OR v_url !~ '^https://[a-zA-Z0-9.-]+(/[^[:space:]?#@]*)?$'
      OR v_url ~ '[[:cntrl:]]' OR position(chr(92) in v_url)>0
      OR jsonb_array_length(p_fields->'events') NOT BETWEEN 1 AND 2
   THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_fields->'events') e(value)
      WHERE jsonb_typeof(e.value) IS DISTINCT FROM 'string' OR e.value#>>'{}' NOT IN ('deal.created','deal.updated'))
   THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
   SELECT array_agg(DISTINCT x ORDER BY x) INTO v_events FROM jsonb_array_elements_text(p_fields->'events') e(x);
   PERFORM pg_advisory_xact_lock(hashtextextended('crm:webhook-registration:'||p_org::text,0));
   IF (SELECT count(*) FROM public.webhooks WHERE organization_id=p_org)>=100
      OR EXISTS(SELECT 1 FROM public.webhooks WHERE organization_id=p_org AND url=v_url)
   THEN RAISE EXCEPTION 'CRM_INTEGRATION_CONFLICT'; END IF;
   INSERT INTO public.webhooks(organization_id,url,events,status,configuration_version)
   VALUES(p_org,v_url,v_events,'inactive',1) RETURNING id,status INTO v_id,v_status;
 ELSIF p_kind='webhook' AND p_mode='pause' THEN
   IF p_id IS NULL OR p_fields<>'{}'::jsonb THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
   UPDATE public.webhooks SET status='inactive' WHERE id=p_id AND organization_id=p_org
    RETURNING id,status INTO v_id,v_status;
 ELSIF p_kind='webhook' AND p_mode='delete_draft' THEN
   IF p_id IS NULL OR p_fields<>'{}'::jsonb THEN RAISE EXCEPTION 'CRM_INTEGRATION_INVALID'; END IF;
   SELECT configuration_version,last_triggered,status INTO v_version,v_last,v_status FROM public.webhooks
     WHERE id=p_id AND organization_id=p_org FOR UPDATE;
   IF NOT FOUND OR v_version<>1 OR v_last IS NOT NULL OR v_status IS DISTINCT FROM 'inactive'
   THEN RAISE EXCEPTION 'CRM_INTEGRATION_HISTORY_PROTECTED'; END IF;
   DELETE FROM public.webhooks WHERE id=p_id AND organization_id=p_org RETURNING id INTO v_id;
   v_status:='deleted';
 ELSE RAISE EXCEPTION 'CRM_INTEGRATION_UNSUPPORTED';
 END IF;
 IF v_id IS NULL THEN RAISE EXCEPTION 'CRM_INTEGRATION_UNCONFIRMED'; END IF;
 -- Only successfully executed branches can reach this fixed action mapping.
 v_action:=CASE
   WHEN p_kind='integration' AND p_mode='disconnect' THEN 'admin.integrations.toggle.committed'
   WHEN p_kind='api_key' AND p_mode='revoke' THEN 'admin.integrations.apikey.revoke.committed'
   WHEN p_kind='webhook' AND p_mode='create_draft' THEN 'admin.integrations.webhook.create.committed'
   WHEN p_kind='webhook' AND p_mode='pause' THEN 'admin.integrations.webhook.pause.committed'
   WHEN p_kind='webhook' AND p_mode='delete_draft' THEN 'admin.integrations.webhook.delete.committed'
 END;
 IF v_action IS NULL THEN RAISE EXCEPTION 'CRM_INTEGRATION_UNCONFIRMED'; END IF;
 INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
   VALUES(p_actor::text,p_org,v_action,'security','target='||v_id::text) RETURNING id INTO v_audit;
 IF v_audit IS NULL THEN RAISE EXCEPTION 'CRM_ADMIN_AUDIT_UNCONFIRMED'; END IF;
 RETURN jsonb_build_object('success',true,'id',v_id,'kind',p_kind,'status',v_status);
END;
$registration$;
REVOKE ALL ON FUNCTION public.crm_manage_integration_registration(uuid,uuid,text,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_manage_integration_registration(uuid,uuid,text,text,uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_import_price_list(p_org uuid,p_actor uuid,p_request uuid,p_input jsonb,p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='5s' AS $fn$
DECLARE previous public.crm_price_list_batches%ROWTYPE; preview jsonb; row_value jsonb; batch uuid;
  product uuid; row_no integer:=0; create_count integer; payload jsonb; manufacturer text; v_audit uuid;
BEGIN
  IF p_org IS NULL OR p_actor IS NULL OR p_request IS NULL THEN RAISE EXCEPTION 'CRM_PRICE_LIST_FORBIDDEN' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.profiles p WHERE p.id=p_actor AND p.organization_id=p_org AND p.status::text='active' AND p.role::text IN ('admin','vendedor') FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CRM_PRICE_LIST_FORBIDDEN' USING ERRCODE='42501'; END IF;
  IF p_input IS NULL OR p_expected IS NULL OR length(p_input::text)>240000 OR length(p_expected::text)>500000 THEN RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023'; END IF;
  -- Serialize with ordinary product edits/inserts/deletes, not only import RPCs.
  LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;
  payload:=jsonb_build_object('input',p_input,'preview',p_expected);
  SELECT * INTO previous FROM public.crm_price_list_batches WHERE organization_id=p_org AND request_id=p_request;
  IF FOUND THEN
    IF previous.actor_id<>p_actor OR previous.request_payload<>payload THEN RAISE EXCEPTION 'CRM_PRICE_LIST_REQUEST_CONFLICT' USING ERRCODE='22023'; END IF;
    RETURN jsonb_build_object('success',true,'id',previous.id,'total',previous.total_products,'created',previous.created_products,'replayed',true);
  END IF;
  preview:=public.crm_preview_price_list(p_org,p_actor,p_input);
  IF preview IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'CRM_PRICE_LIST_PREVIEW_STALE' USING ERRCODE='40001'; END IF;
  SELECT count(*) INTO create_count FROM jsonb_array_elements(preview) v WHERE v->>'disposition'='create';
  manufacturer:=p_input->>'manufacturer';
  INSERT INTO public.crm_price_list_batches(organization_id,actor_id,request_id,name,manufacturer,file_name,currency,total_products,created_products,request_payload)
    VALUES(p_org,p_actor,p_request,p_input->>'name',manufacturer,p_input->>'fileName',p_input->>'currency',jsonb_array_length(preview),create_count,payload) RETURNING id INTO batch;
  FOR row_value IN SELECT value FROM jsonb_array_elements(preview) LOOP
    row_no:=row_no+1;
    IF row_value->>'disposition'='create' THEN
      INSERT INTO public.products(organization_id,sku,name,category,brand,icon,show_sku_on_proposal,cost,price)
        VALUES(p_org,row_value->>'sku',row_value->>'name',row_value->>'category',manufacturer,'Server',true,NULL,NULL) RETURNING id INTO product;
    ELSE
      product:=(row_value->>'product_id')::uuid;
    END IF;
    INSERT INTO public.crm_price_list_items(organization_id,batch_id,line_no,sku,name,category,amount,product_id,disposition)
      VALUES(p_org,batch,row_no,row_value->>'sku',row_value->>'name',row_value->>'category',(row_value->>'amount')::numeric,product,row_value->>'disposition');
  END LOOP;
  -- Exact replays return the existing receipt above, without a new committed audit.
  INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
    VALUES(p_actor::text,p_org,'admin.products.pricelist.update.committed','security','batch='||batch::text) RETURNING id INTO v_audit;
  IF v_audit IS NULL THEN RAISE EXCEPTION 'CRM_ADMIN_AUDIT_UNCONFIRMED'; END IF;
  RETURN jsonb_build_object('success',true,'id',batch,'total',row_no,'created',create_count,'replayed',false);
END $fn$;
REVOKE ALL ON FUNCTION public.crm_import_price_list(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_import_price_list(uuid,uuid,uuid,jsonb,jsonb) TO service_role;
COMMIT;
