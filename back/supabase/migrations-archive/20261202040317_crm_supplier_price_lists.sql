-- REVIEW ONLY: generate the versioned file using the pinned CLI in disposable QA.
-- No change to legacy price/cost fields or existing commercial snapshots.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE public.crm_price_list_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL,
  actor_id uuid NOT NULL, request_id uuid NOT NULL, name text NOT NULL,
  manufacturer text NOT NULL, file_name text NOT NULL, currency text CHECK (currency IS NULL OR currency IN ('BRL','USD')),
  uploaded_at timestamptz NOT NULL DEFAULT now(), total_products integer NOT NULL CHECK (total_products BETWEEN 1 AND 500),
  created_products integer NOT NULL CHECK (created_products BETWEEN 0 AND total_products),
  request_payload jsonb NOT NULL, UNIQUE(organization_id,request_id), UNIQUE(organization_id,id)
);
CREATE INDEX crm_price_list_batches_recent ON public.crm_price_list_batches(organization_id,uploaded_at DESC,id);
CREATE TABLE public.crm_price_list_items (
  organization_id uuid NOT NULL, batch_id uuid NOT NULL, line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 500),
  sku text NOT NULL, name text NOT NULL, category text NOT NULL, amount numeric(14,4) CHECK (amount IS NULL OR amount>0),
  product_id uuid NOT NULL, disposition text NOT NULL CHECK (disposition IN ('existing','create')),
  PRIMARY KEY(batch_id,line_no), UNIQUE(batch_id,sku),
  FOREIGN KEY(organization_id,batch_id) REFERENCES public.crm_price_list_batches(organization_id,id)
  -- product_id is a historical snapshot: deletion of a product must not erase this receipt.
);
CREATE INDEX crm_price_list_items_reference ON public.crm_price_list_items(organization_id,product_id,batch_id);
ALTER TABLE public.crm_price_list_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_price_list_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_price_list_batches, public.crm_price_list_items FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.crm_price_list_batches, public.crm_price_list_items TO service_role;

CREATE FUNCTION public.crm_preview_price_list(p_org uuid,p_actor uuid,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE row_value jsonb; found_product record; matches integer; seen text[] := '{}';
  sku_key text; manufacturer text; preview jsonb := '[]'::jsonb; amount_text text; item_count integer := 0;
  create_count integer := 0; field_name text; max_len integer; has_costs boolean := false;
BEGIN
  IF p_org IS NULL OR p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=p_actor AND p.organization_id=p_org AND p.status::text='active' AND p.role::text IN ('admin','vendedor')) THEN
    RAISE EXCEPTION 'CRM_PRICE_LIST_FORBIDDEN' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR length(p_input::text)>240000 THEN RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023'; END IF;
  IF NOT (p_input ?& ARRAY['name','manufacturer','fileName','currency','allowNew','rows']) OR (SELECT count(*) FROM jsonb_object_keys(p_input))<>6 OR
     jsonb_typeof(p_input->'allowNew') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_input->'currency') NOT IN ('string','null') OR
     (p_input->>'currency' IS NOT NULL AND p_input->>'currency' NOT IN ('BRL','USD')) OR jsonb_typeof(p_input->'rows') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023';
  END IF;
  FOREACH field_name IN ARRAY ARRAY['name','manufacturer','fileName'] LOOP
    max_len:=CASE field_name WHEN 'name' THEN 120 WHEN 'manufacturer' THEN 200 ELSE 255 END;
    IF jsonb_typeof(p_input->field_name) IS DISTINCT FROM 'string' OR length(p_input->>field_name) NOT BETWEEN 1 AND max_len OR
       p_input->>field_name<>btrim(p_input->>field_name) OR p_input->>field_name~'[[:cntrl:]]' THEN
      RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF jsonb_array_length(p_input->'rows') NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023'; END IF;
  manufacturer:=p_input->>'manufacturer';
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_input->'rows') LOOP
    item_count:=item_count+1;
    IF jsonb_typeof(row_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023'; END IF;
    IF NOT (row_value ?& ARRAY['sku','name','category','amount']) OR (SELECT count(*) FROM jsonb_object_keys(row_value))<>4 THEN
      RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023';
    END IF;
    FOREACH field_name IN ARRAY ARRAY['sku','name','category'] LOOP
      max_len:=CASE field_name WHEN 'sku' THEN 300 WHEN 'name' THEN 500 WHEN 'category' THEN 200 ELSE 15 END;
      IF jsonb_typeof(row_value->field_name) IS DISTINCT FROM 'string' OR length(row_value->>field_name) NOT BETWEEN 1 AND max_len OR
         row_value->>field_name<>btrim(row_value->>field_name) OR row_value->>field_name~'[[:cntrl:]]' THEN
        RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID' USING ERRCODE='22023';
      END IF;
    END LOOP;
    amount_text:=row_value->>'amount';
    IF jsonb_typeof(row_value->'amount') NOT IN ('null','string') THEN RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID_AMOUNT' USING ERRCODE='22023'; END IF;
    IF amount_text IS NOT NULL THEN
      has_costs:=true;
      IF amount_text !~ '^(0|[1-9][0-9]{0,9})(\.[0-9]{1,4})?$' THEN RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID_AMOUNT' USING ERRCODE='22023'; END IF;
    IF amount_text::numeric<=0 THEN RAISE EXCEPTION 'CRM_PRICE_LIST_INVALID_AMOUNT' USING ERRCODE='22023'; END IF;
    END IF;
    sku_key:=lower(row_value->>'sku');
    IF sku_key=ANY(seen) THEN RAISE EXCEPTION 'CRM_PRICE_LIST_DUPLICATE_SKU' USING ERRCODE='22023'; END IF;
    seen:=array_append(seen,sku_key);
    SELECT count(*) INTO matches FROM public.products p WHERE p.organization_id=p_org AND lower(btrim(p.sku))=sku_key;
    IF matches>1 THEN RAISE EXCEPTION 'CRM_PRICE_LIST_AMBIGUOUS_SKU' USING ERRCODE='22023'; END IF;
    IF matches=1 THEN
      SELECT p.id,p.name,p.brand INTO found_product FROM public.products p WHERE p.organization_id=p_org AND lower(btrim(p.sku))=sku_key;
      IF lower(btrim(found_product.brand)) IS DISTINCT FROM lower(manufacturer) THEN RAISE EXCEPTION 'CRM_PRICE_LIST_MANUFACTURER_MISMATCH' USING ERRCODE='22023'; END IF;
      preview:=preview||jsonb_build_array(row_value||jsonb_build_object('product_id',found_product.id,'catalog_name',found_product.name,'disposition','existing'));
    ELSE
      IF NOT (p_input->>'allowNew')::boolean THEN RAISE EXCEPTION 'CRM_PRICE_LIST_MISSING_SKU' USING ERRCODE='22023'; END IF;
      create_count:=create_count+1;
      preview:=preview||jsonb_build_array(row_value||jsonb_build_object('product_id',NULL,'catalog_name',NULL,'disposition','create'));
    END IF;
  END LOOP;
  IF has_costs IS DISTINCT FROM (p_input->>'currency' IS NOT NULL) THEN
    RAISE EXCEPTION 'CRM_PRICE_LIST_CURRENCY_MISMATCH' USING ERRCODE='22023';
  END IF;
  IF create_count>0 AND (SELECT count(*) FROM public.products WHERE organization_id=p_org)+create_count>1000 THEN
    RAISE EXCEPTION 'CRM_PRICE_LIST_CATALOG_LIMIT' USING ERRCODE='22023';
  END IF;
  RETURN preview;
END $fn$;

CREATE FUNCTION public.crm_import_price_list(p_org uuid,p_actor uuid,p_request uuid,p_input jsonb,p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' SET lock_timeout='5s' AS $fn$
DECLARE previous public.crm_price_list_batches%ROWTYPE; preview jsonb; row_value jsonb; batch uuid;
  product uuid; row_no integer:=0; create_count integer; payload jsonb; manufacturer text;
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
  RETURN jsonb_build_object('success',true,'id',batch,'total',row_no,'created',create_count,'replayed',false);
END $fn$;
REVOKE ALL ON FUNCTION public.crm_preview_price_list(uuid,uuid,jsonb), public.crm_import_price_list(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_preview_price_list(uuid,uuid,jsonb), public.crm_import_price_list(uuid,uuid,uuid,jsonb,jsonb) TO service_role;
COMMIT;
