-- Candidate additive schema change. No hosted execution is authorized.
-- Validate on disposable PostgreSQL and Supabase first; generate a versioned
-- migration with the CLI only after the contract has been verified.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE SCHEMA IF NOT EXISTS crm_internal;
GRANT USAGE ON SCHEMA crm_internal TO service_role;

-- Only the privileged application RPCs may use these receipts. Store references,
-- not copies of customer documents or financial records.
CREATE TABLE IF NOT EXISTS crm_internal.commercial_transaction_receipts (
    organization_id uuid NOT NULL,
    operation text NOT NULL CHECK (operation IN ('lead_conversion','deal_closure','manual_order')),
    source_id uuid NOT NULL,
    result jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, operation, source_id)
);
ALTER TABLE crm_internal.commercial_transaction_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON crm_internal.commercial_transaction_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON crm_internal.commercial_transaction_receipts TO service_role;

CREATE OR REPLACE FUNCTION crm_internal.require_commercial_actor(
    p_org uuid, p_actor uuid, p_roles text[]
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_role text;
BEGIN
    SELECT role INTO v_role FROM public.profiles
    WHERE id=p_actor AND organization_id=p_org AND status='active' FOR SHARE;
    IF v_role IS NULL OR NOT (v_role=ANY(p_roles)) THEN
        RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='CRM_ACTOR_DENIED';
    END IF;
    RETURN v_role;
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.require_commercial_actor(uuid,uuid,text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.require_commercial_actor(uuid,uuid,text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_convert_lead_atomic(
    p_org uuid, p_actor uuid, p_lead uuid, p_details jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_lead public.leads%ROWTYPE;
    v_cnpj text; v_digits text; v_value numeric;
    v_account uuid; v_contact uuid; v_deal uuid; v_receipt jsonb;
BEGIN
    PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
    SELECT * INTO v_lead FROM public.leads
      WHERE id=p_lead AND organization_id=p_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='CRM_LEAD_NOT_FOUND'; END IF;
    IF jsonb_typeof(p_details) IS DISTINCT FROM 'object'
       OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_details) AS k(key)
          WHERE k.key NOT IN ('cnpj','ie','zip','street','number','complement','neighborhood','city','state')) THEN
        RAISE EXCEPTION 'CRM_LEAD_DETAILS_INVALID';
    END IF;
    v_cnpj := p_details->>'cnpj';
    v_digits := regexp_replace(coalesce(v_cnpj,''),'[^0-9]','','g');
    IF length(v_digits)<>14 OR nullif(btrim(v_lead.company),'') IS NULL
       OR nullif(btrim(v_lead.contact_name),'') IS NULL OR nullif(btrim(v_lead.email),'') IS NULL THEN
        RAISE EXCEPTION 'CRM_LEAD_REQUIRED_FIELDS';
    END IF;
    v_cnpj := substr(v_digits,1,2)||'.'||substr(v_digits,3,3)||'.'||substr(v_digits,6,3)||'/'||substr(v_digits,9,4)||'-'||substr(v_digits,13,2);
    SELECT result INTO v_receipt FROM crm_internal.commercial_transaction_receipts
       WHERE organization_id=p_org AND operation='lead_conversion' AND source_id=p_lead;
    IF FOUND THEN
        IF v_lead.status IS DISTINCT FROM 'Convertido'
           OR regexp_replace(coalesce(v_lead.cnpj,''),'[^0-9]','','g')<>v_digits
           OR NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=(v_receipt->>'account_id')::uuid AND organization_id=p_org)
           OR NOT EXISTS(SELECT 1 FROM public.account_contacts WHERE id=(v_receipt->>'contact_id')::uuid AND account_id=(v_receipt->>'account_id')::uuid AND organization_id=p_org)
           OR NOT EXISTS(SELECT 1 FROM public.deals WHERE id=(v_receipt->>'deal_id')::uuid AND account_id=(v_receipt->>'account_id')::uuid AND organization_id=p_org) THEN
            RAISE EXCEPTION 'CRM_LEAD_RECEIPT_REQUIRES_REVIEW';
        END IF;
        RETURN v_receipt || jsonb_build_object('replayed',true);
    END IF;
    IF v_lead.status IN ('Convertido','Perdido') THEN RAISE EXCEPTION 'CRM_LEAD_NOT_CONVERTIBLE'; END IF;
    -- Same CNPJ conversions serialize, even when sourced from distinct leads.
    PERFORM pg_advisory_xact_lock(hashtextextended('crm:cnpj:'||p_org::text||':'||v_digits,0));
    IF EXISTS(SELECT 1 FROM public.accounts WHERE organization_id=p_org
          AND regexp_replace(coalesce(cnpj,''),'[^0-9]','','g')=v_digits) THEN
        RAISE EXCEPTION 'CRM_LEAD_ACCOUNT_EXISTS';
    END IF;
    v_value := coalesce((to_jsonb(v_lead)->>'value')::numeric,0);
    IF v_value<0 OR v_value::text IN ('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'CRM_LEAD_VALUE_INVALID'; END IF;
    INSERT INTO public.accounts(organization_id,name,cnpj,ie,zip,street,number,complement,neighborhood,city,state,segment,status)
      VALUES(p_org,btrim(v_lead.company),v_cnpj,p_details->>'ie',p_details->>'zip',p_details->>'street',
        p_details->>'number',p_details->>'complement',p_details->>'neighborhood',p_details->>'city',p_details->>'state',
        coalesce(nullif(v_lead.interest,''),'Novos Negócios'),'Ativo') RETURNING id INTO v_account;
    INSERT INTO public.account_contacts(organization_id,account_id,name,email,mobile_phone,role,is_primary)
      VALUES(p_org,v_account,btrim(v_lead.contact_name),v_lead.email,v_lead.phone,'Contato Comercial',true) RETURNING id INTO v_contact;
    INSERT INTO public.deals(organization_id,account_id,owner_id,title,company,stage,value,probability,expected_close_date)
      VALUES(p_org,v_account,p_actor,'Oportunidade: '||coalesce(nullif(v_lead.interest,''),'Novos Produtos'),
        btrim(v_lead.company),'qualification',v_value,30,current_date+30) RETURNING id INTO v_deal;
    UPDATE public.leads SET status='Convertido',cnpj=v_cnpj,ie=p_details->>'ie',zip=p_details->>'zip',
        street=p_details->>'street',number=p_details->>'number',complement=p_details->>'complement',
        neighborhood=p_details->>'neighborhood',city=p_details->>'city',state=p_details->>'state'
      WHERE id=p_lead AND organization_id=p_org;
    v_receipt := jsonb_build_object('success',true,'account_id',v_account,'contact_id',v_contact,'deal_id',v_deal);
    INSERT INTO crm_internal.commercial_transaction_receipts VALUES(p_org,'lead_conversion',p_lead,v_receipt);
    RETURN v_receipt || jsonb_build_object('replayed',false);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_convert_lead_atomic(uuid,uuid,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_convert_lead_atomic(uuid,uuid,uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_close_deal_atomic(
    p_org uuid, p_actor uuid, p_deal uuid, p_evidence uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_deal public.deals%ROWTYPE; v_role text; v_order public.sales_orders%ROWTYPE;
    v_group record; v_receipt jsonb; v_ids jsonb := '[]'::jsonb; v_orders jsonb; v_won timestamptz;
BEGIN
    v_role := crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
    SELECT * INTO v_deal FROM public.deals WHERE id=p_deal AND organization_id=p_org FOR UPDATE;
    IF NOT FOUND OR (v_role='vendedor' AND v_deal.owner_id IS DISTINCT FROM p_actor) THEN
        RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DEAL_DENIED';
    END IF;
    SELECT result INTO v_receipt FROM crm_internal.commercial_transaction_receipts
       WHERE organization_id=p_org AND operation='deal_closure' AND source_id=p_deal;
    IF FOUND THEN
        IF v_deal.stage IS DISTINCT FROM 'won' OR (v_receipt->>'evidence_id')::uuid IS DISTINCT FROM p_evidence
          OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(v_receipt->'order_ids') AS ids(id)
              WHERE NOT EXISTS(SELECT 1 FROM public.sales_orders s WHERE s.id=ids.id::uuid AND s.deal_id=p_deal AND s.organization_id=p_org)) THEN
            RAISE EXCEPTION 'CRM_DEAL_RECEIPT_REQUIRES_REVIEW';
        END IF;
        SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) INTO v_orders FROM public.sales_orders s
            WHERE s.organization_id=p_org AND s.deal_id=p_deal
              AND s.id IN (SELECT value::uuid FROM jsonb_array_elements_text(v_receipt->'order_ids'));
        RETURN jsonb_build_object('success',true,'orders',v_orders,'won_at',v_receipt->'won_at','replayed',true);
    END IF;
    IF v_deal.stage='lost' OR EXISTS(SELECT 1 FROM public.sales_orders WHERE deal_id=p_deal AND organization_id=p_org) THEN
        RAISE EXCEPTION 'CRM_DEAL_EXISTING_ORDERS_OR_LOST';
    END IF;
    -- Require the exact persisted evidence selected in the existing closing wizard.
    PERFORM 1 FROM public.documents WHERE id=p_evidence AND organization_id=p_org
        AND entity_type='deal' AND entity_id=p_deal
        AND category IN ('email_confirmacao','ordem_compra','proposta_assinada')
        AND nullif(file_path,'') IS NOT NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CRM_DEAL_EVIDENCE_REQUIRED'; END IF;
    IF v_deal.account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=v_deal.account_id AND organization_id=p_org) THEN
        RAISE EXCEPTION 'CRM_DEAL_ACCOUNT_INVALID';
    END IF;
    PERFORM 1 FROM public.deal_products WHERE deal_id=p_deal ORDER BY id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CRM_DEAL_NO_PRODUCTS'; END IF;
    IF EXISTS(SELECT 1 FROM public.deal_products p WHERE p.deal_id=p_deal
       AND (p.organization_id IS DISTINCT FROM p_org OR nullif(btrim(p.name),'') IS NULL
            OR p.quantity IS NULL OR p.quantity<=0 OR p.quantity::text IN ('NaN','Infinity','-Infinity')
            OR p.unit_price IS NULL OR p.unit_price<0 OR p.unit_price::text IN ('NaN','Infinity','-Infinity')
            OR (p.distributor_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts a WHERE a.id=p.distributor_id AND a.organization_id=p_org)))) THEN
        RAISE EXCEPTION 'CRM_DEAL_PRODUCT_INVALID';
    END IF;
    -- Preserve existing quantity-times-unit-price and grouping by distributor.
    -- Optional-item and recurring-pricing policies are not silently redefined here.
    FOR v_group IN SELECT distributor_id, sum(quantity*unit_price) AS total
       FROM public.deal_products WHERE deal_id=p_deal AND organization_id=p_org
       GROUP BY distributor_id ORDER BY distributor_id NULLS FIRST
    LOOP
        INSERT INTO public.sales_orders(organization_id,deal_id,distributor_id,status,billing_entity,total_value,created_by)
            VALUES(p_org,p_deal,v_group.distributor_id,'pedido_gerado',
                CASE WHEN v_deal.billing_type='direct' THEN 'infodive' ELSE 'distributor' END,v_group.total,p_actor)
            RETURNING * INTO v_order;
        INSERT INTO public.sales_order_items(organization_id,sales_order_id,product_sku,product_name,quantity,unit_price,cost,margin,external_id)
            SELECT p_org,v_order.id,sku,name,quantity,unit_price,cost,margin,external_id FROM public.deal_products
            WHERE organization_id=p_org AND deal_id=p_deal AND distributor_id IS NOT DISTINCT FROM v_group.distributor_id;
        v_ids := v_ids || jsonb_build_array(v_order.id);
    END LOOP;
    v_won := coalesce(v_deal.won_at,now());
    UPDATE public.deals SET stage='won',probability=100,won_at=v_won WHERE id=p_deal AND organization_id=p_org;
    v_receipt := jsonb_build_object('order_ids',v_ids,'evidence_id',p_evidence,'won_at',v_won);
    INSERT INTO crm_internal.commercial_transaction_receipts VALUES(p_org,'deal_closure',p_deal,v_receipt);
    SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) INTO v_orders FROM public.sales_orders s
      WHERE s.organization_id=p_org AND s.deal_id=p_deal AND s.id IN(SELECT value::uuid FROM jsonb_array_elements_text(v_ids));
    RETURN jsonb_build_object('success',true,'orders',v_orders,'won_at',v_won,'replayed',false);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_close_deal_atomic(uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_close_deal_atomic(uuid,uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_create_order_atomic(
    p_org uuid, p_actor uuid, p_request uuid, p_order jsonb, p_items jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_role text; v_deal public.deals%ROWTYPE; v_order public.sales_orders%ROWTYPE;
    v_dist uuid; v_branch uuid; v_total numeric; v_receipt jsonb; v_intent jsonb;
BEGIN
    v_role := crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
    IF p_request IS NULL OR jsonb_typeof(p_order) IS DISTINCT FROM 'object'
       OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items)=0
       OR jsonb_array_length(p_items)>5000
       OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_order) AS k(key)
            WHERE k.key NOT IN ('deal_id','distributor_id','distributor_branch_id','status','billing_entity','total_value')) THEN
        RAISE EXCEPTION 'CRM_ORDER_INVALID';
    END IF;
    SELECT * INTO v_deal FROM public.deals WHERE id=(p_order->>'deal_id')::uuid AND organization_id=p_org FOR UPDATE;
    IF NOT FOUND OR (v_role='vendedor' AND v_deal.owner_id IS DISTINCT FROM p_actor) THEN
        RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_ORDER_DEAL_DENIED';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('crm:manual-order:'||p_org::text||':'||p_request::text,0));
    -- Digest the canonical JSONB request; do not duplicate commercial data in receipts.
    v_intent := jsonb_build_object('digest',encode(sha256(convert_to(jsonb_build_array(p_order,p_items)::text,'UTF8')),'hex'),'actor_id',p_actor,'deal_id',v_deal.id);
    SELECT result INTO v_receipt FROM crm_internal.commercial_transaction_receipts WHERE organization_id=p_org AND operation='manual_order' AND source_id=p_request;
    IF FOUND THEN
        IF (v_receipt->'intent') IS DISTINCT FROM v_intent THEN RAISE EXCEPTION 'CRM_ORDER_REQUEST_CONFLICT'; END IF;
        SELECT * INTO v_order FROM public.sales_orders WHERE id=(v_receipt->>'order_id')::uuid AND organization_id=p_org AND deal_id=v_deal.id;
        IF NOT FOUND THEN RAISE EXCEPTION 'CRM_ORDER_RECEIPT_REQUIRES_REVIEW'; END IF;
        RETURN to_jsonb(v_order);
    END IF;
    v_dist := nullif(p_order->>'distributor_id','')::uuid;
    v_branch := nullif(p_order->>'distributor_branch_id','')::uuid;
    IF coalesce(p_order->>'status','pedido_gerado')<>'pedido_gerado'
       OR coalesce(p_order->>'billing_entity','infodive') NOT IN ('infodive','distributor')
       OR (v_dist IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=v_dist AND organization_id=p_org))
       OR (v_branch IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.account_branches WHERE id=v_branch AND organization_id=p_org AND account_id=v_dist)) THEN
        RAISE EXCEPTION 'CRM_ORDER_LINK_INVALID';
    END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_items) AS j(item)
       WHERE jsonb_typeof(j.item)<>'object'
         OR EXISTS(SELECT 1 FROM jsonb_object_keys(CASE WHEN jsonb_typeof(j.item)='object' THEN j.item ELSE '{}'::jsonb END) AS k(key)
             WHERE k.key NOT IN ('product_sku','product_name','quantity','unit_price','cost','margin','external_id'))) THEN
        RAISE EXCEPTION 'CRM_ORDER_ITEM_FIELDS';
    END IF;
    IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_items) AS i(product_name text,quantity numeric,unit_price numeric,cost numeric,margin numeric)
        WHERE nullif(btrim(i.product_name),'') IS NULL OR i.quantity IS NULL OR i.quantity<=0 OR i.quantity::text IN ('NaN','Infinity','-Infinity')
        OR i.unit_price IS NULL OR i.unit_price<0 OR i.unit_price::text IN ('NaN','Infinity','-Infinity')
        OR i.cost::text IN ('NaN','Infinity','-Infinity') OR i.margin::text IN ('NaN','Infinity','-Infinity')) THEN
        RAISE EXCEPTION 'CRM_ORDER_ITEM_INVALID';
    END IF;
    SELECT sum(i.quantity*i.unit_price) INTO v_total FROM jsonb_to_recordset(p_items) AS i(quantity numeric,unit_price numeric);
    IF p_order->>'total_value' IS NULL OR round((p_order->>'total_value')::numeric,2) IS DISTINCT FROM round(v_total,2) THEN
        RAISE EXCEPTION 'CRM_ORDER_TOTAL_MISMATCH';
    END IF;
    INSERT INTO public.sales_orders(organization_id,deal_id,distributor_id,distributor_branch_id,status,billing_entity,total_value,created_by)
        VALUES(p_org,v_deal.id,v_dist,v_branch,'pedido_gerado',p_order->>'billing_entity',v_total,p_actor) RETURNING * INTO v_order;
    INSERT INTO public.sales_order_items(organization_id,sales_order_id,product_sku,product_name,quantity,unit_price,cost,margin,external_id)
        SELECT p_org,v_order.id,i.product_sku,i.product_name,i.quantity,i.unit_price,i.cost,i.margin,i.external_id
        FROM jsonb_to_recordset(p_items) AS i(product_sku text,product_name text,quantity numeric,unit_price numeric,cost numeric,margin numeric,external_id text);
    INSERT INTO crm_internal.commercial_transaction_receipts VALUES(p_org,'manual_order',p_request,jsonb_build_object('order_id',v_order.id,'intent',v_intent));
    RETURN to_jsonb(v_order);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_create_order_atomic(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_create_order_atomic(uuid,uuid,uuid,jsonb,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_link_invoice_atomic(
    p_org uuid, p_actor uuid, p_order uuid, p_expected_status text,
    p_path text, p_number text, p_installments jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_role text; v_order public.sales_orders%ROWTYPE; v_count integer;
BEGIN
    v_role := crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
    SELECT * INTO v_order FROM public.sales_orders WHERE id=p_order AND organization_id=p_org FOR UPDATE;
    IF NOT FOUND OR (v_role='vendedor' AND NOT EXISTS(SELECT 1 FROM public.deals WHERE id=v_order.deal_id AND organization_id=p_org AND owner_id=p_actor)) THEN
        RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_INVOICE_ORDER_DENIED';
    END IF;
    IF p_path IS NULL OR p_path !~ ('^'||p_org::text||'/invoices/'||p_order::text||'_[0-9a-f-]{36}\.(pdf|xml)$')
       OR p_number IS NULL OR p_number !~ '^[0-9]{1,9}$' OR p_number::numeric<=0
       OR jsonb_typeof(p_installments) IS DISTINCT FROM 'array' OR jsonb_array_length(p_installments)>1000 THEN
        RAISE EXCEPTION 'CRM_INVOICE_INPUT_INVALID';
    END IF;
    -- Only a replay of the exact linked object can succeed idempotently.
    IF v_order.invoice_url IS NOT NULL AND v_order.invoice_url<>'' THEN
        IF v_order.invoice_url=p_path AND v_order.tax_invoice_number=p_number THEN
            RETURN jsonb_build_object('success',true,'replayed',true,'order_id',p_order);
        END IF;
        RAISE EXCEPTION 'CRM_INVOICE_ALREADY_LINKED';
    END IF;
    IF v_order.status IS DISTINCT FROM p_expected_status THEN RAISE EXCEPTION 'CRM_INVOICE_STALE_STATUS'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_installments) AS i("dueDate" date,amount numeric)
        WHERE i."dueDate" IS NULL OR i.amount IS NULL OR i.amount<=0 OR i.amount::text IN ('NaN','Infinity','-Infinity')) THEN
        RAISE EXCEPTION 'CRM_INVOICE_INSTALLMENT_INVALID';
    END IF;
    IF jsonb_array_length(p_installments)>0 AND EXISTS(SELECT 1 FROM public.sales_order_installments WHERE sales_order_id=p_order AND organization_id=p_org) THEN
        RAISE EXCEPTION 'CRM_INVOICE_EXISTING_INSTALLMENTS';
    END IF;
    INSERT INTO public.sales_order_installments(organization_id,sales_order_id,due_date,amount,status)
        SELECT p_org,p_order,i."dueDate",i.amount,'pending' FROM jsonb_to_recordset(p_installments) AS i("dueDate" date,amount numeric);
    GET DIAGNOSTICS v_count = ROW_COUNT;
    UPDATE public.sales_orders SET invoice_url=p_path,tax_invoice_number=p_number,
        status=CASE WHEN status IN ('pending','pedido_gerado') THEN 'nf_emitida' ELSE status END,
        billed_at=coalesce(billed_at,now())
        WHERE id=p_order AND organization_id=p_org;
    RETURN jsonb_build_object('success',true,'replayed',false,'order_id',p_order,'installments',v_count);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_link_invoice_atomic(uuid,uuid,uuid,text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_link_invoice_atomic(uuid,uuid,uuid,text,text,text,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_apply_goals_atomic(
    p_org uuid, p_actor uuid, p_scenario uuid, p_weights jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_scenario public.scenarios%ROWTYPE; v_count integer; v_updated integer;
    v_q jsonb; v_q1 numeric; v_q2 numeric; v_q3 numeric; v_q4 numeric;
    v_total numeric; v_sum numeric; v_weight_count integer; v_distinct integer;
BEGIN
    -- Serialize tenant-wide distributions before acquiring any profile locks.
    PERFORM pg_advisory_xact_lock(hashtextextended('crm:goals:'||p_org::text,0));
    PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager']);
    SELECT * INTO v_scenario FROM public.scenarios WHERE id=p_scenario AND user_id=p_actor
      AND (to_jsonb(scenarios)->>'organization_id' IS NULL OR to_jsonb(scenarios)->>'organization_id'=p_org::text) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_GOALS_SCENARIO_DENIED'; END IF;
    v_total := v_scenario.revenue_goal;
    v_q := coalesce(v_scenario.quarterly_percentages,'{"q1":25,"q2":25,"q3":25,"q4":25}'::jsonb);
    IF v_total IS NULL OR v_total<=0 OR v_total::text IN ('NaN','Infinity','-Infinity') OR jsonb_typeof(v_q)<>'object'
       OR EXISTS(SELECT 1 FROM unnest(ARRAY['q1','q2','q3','q4']) AS k(key) WHERE jsonb_typeof(v_q->k.key) IS DISTINCT FROM 'number') THEN
        RAISE EXCEPTION 'CRM_GOALS_SCENARIO_INVALID';
    END IF;
    v_q1 := (v_q->>'q1')::numeric; v_q2 := (v_q->>'q2')::numeric;
    v_q3 := (v_q->>'q3')::numeric; v_q4 := (v_q->>'q4')::numeric;
    IF least(v_q1,v_q2,v_q3,v_q4)<0 OR greatest(v_q1,v_q2,v_q3,v_q4)>100
       OR abs(v_q1+v_q2+v_q3+v_q4-100)>=0.5 THEN RAISE EXCEPTION 'CRM_GOALS_QUARTERS_INVALID'; END IF;
    -- Preserve current recipient policy (all organization profiles); any business
    -- change to eligible employees requires a separate reviewed decision.
    PERFORM 1 FROM public.profiles WHERE organization_id=p_org ORDER BY id FOR UPDATE;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    IF v_count=0 THEN RAISE EXCEPTION 'CRM_GOALS_NO_RECIPIENTS'; END IF;
    IF p_weights IS NOT NULL THEN
        IF jsonb_typeof(p_weights)<>'array' OR jsonb_array_length(p_weights)<>v_count THEN RAISE EXCEPTION 'CRM_GOALS_WEIGHTS_INVALID'; END IF;
        IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_weights) AS w(user_id uuid,weight numeric)
              WHERE w.user_id IS NULL OR w.weight IS NULL OR w.weight<0 OR w.weight>100 OR w.weight::text IN ('NaN','Infinity','-Infinity')
              OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=w.user_id AND p.organization_id=p_org)) THEN
            RAISE EXCEPTION 'CRM_GOALS_WEIGHTS_INVALID';
        END IF;
        SELECT count(*),count(DISTINCT user_id),sum(weight) INTO v_weight_count,v_distinct,v_sum
            FROM jsonb_to_recordset(p_weights) AS w(user_id uuid,weight numeric);
        IF v_weight_count<>v_count OR v_distinct<>v_count OR abs(v_sum-100)>=0.5 THEN RAISE EXCEPTION 'CRM_GOALS_WEIGHTS_INVALID'; END IF;
    END IF;
    WITH recipients AS (
        SELECT p.id, v_total * CASE WHEN p_weights IS NULL THEN 1.0/v_count
            ELSE (SELECT w.weight/100 FROM jsonb_to_recordset(p_weights) AS w(user_id uuid,weight numeric) WHERE w.user_id=p.id) END AS monthly
        FROM public.profiles p WHERE p.organization_id=p_org
    )
    UPDATE public.profiles p SET monthly_goal=r.monthly, yearly_goal=r.monthly*12,
      quarterly_goals=jsonb_build_object('q1',r.monthly*12*v_q1/100,'q2',r.monthly*12*v_q2/100,
        'q3',r.monthly*12*v_q3/100,'q4',r.monthly*12*v_q4/100)
    FROM recipients r WHERE p.id=r.id AND p.organization_id=p_org;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated<>v_count THEN RAISE EXCEPTION 'CRM_GOALS_INCOMPLETE'; END IF;
    RETURN jsonb_build_object('success',true,'updated',v_updated);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_apply_goals_atomic(uuid,uuid,uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_apply_goals_atomic(uuid,uuid,uuid,jsonb) TO service_role;


-- Explicit business fields only; never carry over identity, timestamps, signed
-- proposal metadata, commission settlement, foreign parents or other history.
CREATE OR REPLACE FUNCTION crm_internal.copy_business_fields(p_row jsonb, p_keys text[])
RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
    SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb)
    FROM jsonb_each(p_row) WHERE key=ANY(p_keys)
$$;
REVOKE ALL ON FUNCTION crm_internal.copy_business_fields(jsonb,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.copy_business_fields(jsonb,text[]) TO service_role;

-- Insert only explicitly supplied columns, allowing database defaults for all
-- remaining fields. Table identifiers are restricted; JSON keys are quoted and
-- checked against the actual table, and all values are passed as parameters.
CREATE OR REPLACE FUNCTION crm_internal.insert_commercial_row(p_table regclass,p_row jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_columns text; v_result jsonb;
BEGIN
    IF p_table NOT IN ('public.deals'::regclass,'public.deal_products'::regclass)
       OR jsonb_typeof(p_row) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'CRM_ROW_INVALID'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_row) AS k(key)
      WHERE NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=p_table AND a.attname=k.key
        AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated='' AND a.attidentity='')) THEN
      RAISE EXCEPTION 'CRM_ROW_COLUMN_INVALID';
    END IF;
    SELECT string_agg(format('%I',key),',' ORDER BY key) INTO v_columns FROM jsonb_object_keys(p_row) AS k(key);
    IF v_columns IS NULL THEN RAISE EXCEPTION 'CRM_ROW_INVALID'; END IF;
    EXECUTE format('INSERT INTO %s AS t (%s) SELECT %s FROM jsonb_populate_record(NULL::%s,$1) RETURNING to_jsonb(t)',
        p_table,v_columns,v_columns,p_table) INTO v_result USING p_row;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.insert_commercial_row(regclass,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.insert_commercial_row(regclass,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION crm_internal.lock_owned_deal(p_org uuid,p_actor uuid,p_deal uuid,p_edit boolean)
RETURNS public.deals LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_role text; v_deal public.deals%ROWTYPE;
BEGIN
    v_role:=crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
    SELECT * INTO v_deal FROM public.deals WHERE id=p_deal AND organization_id=p_org FOR UPDATE;
    IF NOT FOUND OR (v_role='vendedor' AND v_deal.owner_id IS DISTINCT FROM p_actor) THEN
      RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DEAL_DENIED';
    END IF;
    IF p_edit AND (v_deal.stage='won' OR EXISTS(SELECT 1 FROM public.sales_orders WHERE deal_id=p_deal AND organization_id=p_org)) THEN
      RAISE EXCEPTION 'CRM_DEAL_PRODUCTS_FROZEN';
    END IF;
    RETURN v_deal;
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.lock_owned_deal(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.lock_owned_deal(uuid,uuid,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION crm_internal.product_business_keys() RETURNS text[]
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT ARRAY['product_id','name','display_name','sku','description','quantity','unit_price','cost','margin',
 'category','subcategory','manufacturer','brand','notes','duration','duration_unit','is_bid','bid_number','bid_validity','is_usd','usd_cost','exchange_rate',
 'present_in_usd','billing_type','distributor_id','distributor_branch_id','distributor_cnpj','is_optional',
 'parent_id','show_sku_on_proposal','show_description_on_proposal','catalog_description','display_order',
 'custom_label','tech_details','pricing_model','duration_months','external_id','ncm','icms','ipi','expiration_date']::text[]
$$;
REVOKE ALL ON FUNCTION crm_internal.product_business_keys() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.product_business_keys() TO service_role;

CREATE OR REPLACE FUNCTION crm_internal.validate_commercial_product(p_org uuid,p_deal uuid,p_id uuid,p_row jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_product public.deal_products%ROWTYPE; v_parent uuid; v_seen uuid[]:=ARRAY[p_id]; v_next uuid;
BEGIN
    v_product:=jsonb_populate_record(NULL::public.deal_products,p_row);
    IF nullif(btrim(v_product.name),'') IS NULL
       OR v_product.quantity IS NULL OR v_product.quantity<=0 OR v_product.quantity::text IN ('NaN','Infinity','-Infinity')
       OR (p_row->>'quantity')::numeric<>trunc((p_row->>'quantity')::numeric)
       OR v_product.unit_price IS NULL OR v_product.unit_price<0 OR v_product.unit_price::text IN ('NaN','Infinity','-Infinity')
       OR v_product.cost<0 OR v_product.cost::text IN ('NaN','Infinity','-Infinity')
       OR v_product.margin::text IN ('NaN','Infinity','-Infinity')
       OR (v_product.product_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.products WHERE id=v_product.product_id AND organization_id=p_org))
       OR (v_product.distributor_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=v_product.distributor_id AND organization_id=p_org))
       OR (nullif(p_row->>'distributor_branch_id','') IS NOT NULL AND NOT EXISTS(
          SELECT 1 FROM public.account_branches WHERE id=(p_row->>'distributor_branch_id')::uuid AND organization_id=p_org AND account_id=v_product.distributor_id))
       OR (p_row->>'pricing_model' IS NOT NULL AND p_row->>'pricing_model' NOT IN ('one_time','monthly','annual'))
       OR (p_row->>'billing_type' IS NOT NULL AND p_row->>'billing_type' NOT IN ('direct','indirect'))
       OR (p_row->>'exchange_rate' IS NOT NULL AND ((p_row->>'exchange_rate')::numeric<=0 OR (p_row->>'exchange_rate') IN ('NaN','Infinity','-Infinity')))
       OR (p_row->>'usd_cost' IS NOT NULL AND ((p_row->>'usd_cost')::numeric<0 OR (p_row->>'usd_cost') IN ('NaN','Infinity','-Infinity')))
    THEN RAISE EXCEPTION 'CRM_PRODUCT_INVALID'; END IF;
    -- Follow the full ancestor chain, refusing cycles and foreign links.
    v_parent:=v_product.parent_id;
    WHILE v_parent IS NOT NULL LOOP
        IF v_parent=ANY(v_seen) THEN RAISE EXCEPTION 'CRM_PRODUCT_PARENT_CYCLE'; END IF;
        v_seen:=array_append(v_seen,v_parent);
        SELECT parent_id INTO v_next FROM public.deal_products WHERE id=v_parent AND deal_id=p_deal AND organization_id=p_org;
        IF NOT FOUND THEN RAISE EXCEPTION 'CRM_PRODUCT_PARENT_INVALID'; END IF;
        v_parent:=v_next;
    END LOOP;
    -- Keep the existing null-safe currency contract. No fabricated rate.
    IF p_row ? 'present_in_usd' THEN
      p_row:=p_row||jsonb_build_object('present_in_usd',coalesce((p_row->>'present_in_usd')::boolean,false)
        AND coalesce((p_row->>'is_usd')::boolean,false) AND coalesce((p_row->>'exchange_rate')::numeric,0)>0);
    END IF;
    RETURN p_row;
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.validate_commercial_product(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.validate_commercial_product(uuid,uuid,uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_duplicate_deal_atomic(p_org uuid,p_actor uuid,p_deal uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_deal public.deals%ROWTYPE; v_new uuid:=gen_random_uuid(); v_owner text; v_result jsonb;
    v_item public.deal_products%ROWTYPE; v_id uuid; v_map jsonb:='{}'::jsonb; v_payload jsonb; v_count integer:=0;
BEGIN
    v_deal:=crm_internal.lock_owned_deal(p_org,p_actor,p_deal,false);
    IF v_deal.account_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=v_deal.account_id AND organization_id=p_org)
    THEN RAISE EXCEPTION 'CRM_DEAL_ACCOUNT_INVALID'; END IF;
    SELECT full_name INTO v_owner FROM public.profiles WHERE id=p_actor AND organization_id=p_org;
    PERFORM 1 FROM public.deal_products WHERE deal_id=p_deal ORDER BY id FOR UPDATE;
    IF EXISTS(SELECT 1 FROM public.deal_products WHERE deal_id=p_deal AND organization_id IS DISTINCT FROM p_org)
    THEN RAISE EXCEPTION 'CRM_DEAL_PRODUCT_INVALID'; END IF;
    v_payload:=crm_internal.copy_business_fields(to_jsonb(v_deal),
      ARRAY['account_id','company','value','probability','stage','tags','description','expected_close_date',
        'billing_type','distributor_id','distributor_contact_id','manufacturer_contact_id','supplier_id',
        'client_contact_id','lead_source','next_step','commission_deduction','is_new_client','custom_fields']);
    IF (v_payload->>'distributor_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=(v_payload->>'distributor_id')::uuid AND organization_id=p_org))
       OR (v_payload->>'supplier_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=(v_payload->>'supplier_id')::uuid AND organization_id=p_org))
       OR EXISTS(SELECT 1 FROM unnest(ARRAY['client_contact_id','distributor_contact_id','manufacturer_contact_id']) AS k(key)
          WHERE v_payload->>k.key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.account_contacts c WHERE c.id=(v_payload->>k.key)::uuid AND c.organization_id=p_org))
    THEN RAISE EXCEPTION 'CRM_DEAL_ACCOUNT_INVALID'; END IF;
    IF v_deal.stage IN ('won','lost') THEN v_payload:=v_payload||jsonb_build_object('stage','qualification','probability',20); END IF;
    v_result:=crm_internal.insert_commercial_row('public.deals'::regclass,
        v_payload||jsonb_build_object('id',v_new,'organization_id',p_org,'owner_id',p_actor,
        'owner',v_owner,'title','Cópia de '||v_deal.title,'days_in_stage',0));
    FOR v_item IN SELECT * FROM public.deal_products WHERE deal_id=p_deal AND organization_id=p_org ORDER BY id LOOP
      v_id:=gen_random_uuid();
      v_payload:=crm_internal.copy_business_fields(to_jsonb(v_item),crm_internal.product_business_keys());
      -- Validate the original chain; copy parents in a second pass using new IDs.
      v_payload:=crm_internal.validate_commercial_product(p_org,p_deal,v_item.id,v_payload);
      PERFORM crm_internal.insert_commercial_row('public.deal_products'::regclass,
        v_payload||jsonb_build_object('id',v_id,'organization_id',p_org,'deal_id',v_new,'parent_id',NULL));
      v_map:=v_map||jsonb_build_object(v_item.id::text,v_id);
      v_count:=v_count+1;
    END LOOP;
    FOR v_item IN SELECT * FROM public.deal_products WHERE deal_id=p_deal AND organization_id=p_org AND parent_id IS NOT NULL LOOP
      IF v_map->>v_item.parent_id::text IS NULL THEN RAISE EXCEPTION 'CRM_PRODUCT_PARENT_INVALID'; END IF;
      UPDATE public.deal_products SET parent_id=(v_map->>v_item.parent_id::text)::uuid
        WHERE id=(v_map->>v_item.id::text)::uuid AND deal_id=v_new AND organization_id=p_org;
    END LOOP;
    RETURN jsonb_build_object('success',true,'deal',v_result,'products',v_count);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_duplicate_deal_atomic(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_duplicate_deal_atomic(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_mutate_deal_products(p_org uuid,p_actor uuid,p_deal uuid,p_mode text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_deal public.deals%ROWTYPE; v_item public.deal_products%ROWTYPE; v_entry jsonb; v_values jsonb;
    v_id uuid; v_ids uuid[]; v_count integer; v_result jsonb:='[]'::jsonb; v_row jsonb; v_set text;
BEGIN
    IF p_mode IS NULL OR p_mode NOT IN ('add','update','delete','reorder') OR jsonb_typeof(p_payload) IS DISTINCT FROM 'array'
      OR jsonb_array_length(p_payload)=0 OR jsonb_array_length(p_payload)>5000 THEN RAISE EXCEPTION 'CRM_PRODUCT_INPUT_INVALID'; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload) AS j(value) WHERE jsonb_typeof(j.value) IS DISTINCT FROM 'object')
    THEN RAISE EXCEPTION 'CRM_PRODUCT_INPUT_INVALID'; END IF;
    IF p_mode<>'add' THEN
        SELECT array_agg((j.value->>'id')::uuid),count(DISTINCT (j.value->>'id')::uuid) INTO v_ids,v_count FROM jsonb_array_elements(p_payload) AS j(value);
        IF v_count<>jsonb_array_length(p_payload) THEN RAISE EXCEPTION 'CRM_PRODUCT_INPUT_INVALID'; END IF;
        SELECT deal_id INTO p_deal FROM public.deal_products WHERE id=v_ids[1] AND organization_id=p_org;
        IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DEAL_DENIED'; END IF;
    END IF;
    v_deal:=crm_internal.lock_owned_deal(p_org,p_actor,p_deal,true);
    -- After the parent lock, recheck every target and use one transaction.
    IF p_mode<>'add' THEN
        PERFORM 1 FROM public.deal_products WHERE id=ANY(v_ids) AND deal_id=p_deal AND organization_id=p_org ORDER BY id FOR UPDATE;
        GET DIAGNOSTICS v_count=ROW_COUNT;
        IF v_count<>cardinality(v_ids) THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DEAL_DENIED'; END IF;
    END IF;
    FOR v_entry IN SELECT value FROM jsonb_array_elements(p_payload) LOOP
        IF p_mode='add' THEN
            IF EXISTS(SELECT 1 FROM jsonb_object_keys(v_entry) AS k(key) WHERE NOT (k.key=ANY(crm_internal.product_business_keys())))
            THEN RAISE EXCEPTION 'CRM_PRODUCT_INPUT_INVALID'; END IF;
            v_id:=gen_random_uuid();
            v_values:=crm_internal.validate_commercial_product(p_org,p_deal,v_id,v_entry);
            v_row:=crm_internal.insert_commercial_row('public.deal_products'::regclass,
                v_values||jsonb_build_object('id',v_id,'deal_id',p_deal,'organization_id',p_org));
        ELSE
            v_id:=(v_entry->>'id')::uuid;
            IF p_mode='delete' THEN
                IF v_entry-'id'<>'{}'::jsonb THEN RAISE EXCEPTION 'CRM_PRODUCT_INPUT_INVALID'; END IF;
                IF EXISTS(SELECT 1 FROM public.deal_products c WHERE c.parent_id=v_id AND (c.deal_id IS DISTINCT FROM p_deal OR c.organization_id IS DISTINCT FROM p_org))
                THEN RAISE EXCEPTION 'CRM_PRODUCT_PARENT_INVALID'; END IF;
                DELETE FROM public.deal_products WHERE id=v_id AND deal_id=p_deal AND organization_id=p_org;
                CONTINUE;
            END IF;
            v_values:=v_entry-'id';
            IF v_values='{}'::jsonb OR (p_mode='reorder' AND (v_values-'display_order'<>'{}'::jsonb OR NOT v_values?'display_order'))
              OR EXISTS(SELECT 1 FROM jsonb_object_keys(v_values) AS k(key) WHERE NOT (k.key=ANY(crm_internal.product_business_keys())))
            THEN RAISE EXCEPTION 'CRM_PRODUCT_INPUT_INVALID'; END IF;
            IF v_values?'display_order' AND ((v_values->>'display_order')::integer<0 OR v_values->>'display_order' IS NULL) THEN RAISE EXCEPTION 'CRM_PRODUCT_INPUT_INVALID'; END IF;
            SELECT * INTO v_item FROM public.deal_products WHERE id=v_id AND deal_id=p_deal AND organization_id=p_org;
            v_row:=crm_internal.validate_commercial_product(p_org,p_deal,v_id,to_jsonb(v_item)||v_values);
            -- Normalize currency only when its state was edited.
            IF v_values ?| ARRAY['is_usd','usd_cost','exchange_rate','present_in_usd'] AND v_row?'present_in_usd' THEN
                v_values:=v_values||jsonb_build_object('present_in_usd',v_row->'present_in_usd');
            END IF;
            IF EXISTS(SELECT 1 FROM jsonb_object_keys(v_values) AS k(key)
              WHERE NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid='public.deal_products'::regclass
                AND a.attname=k.key AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated='' AND a.attidentity=''))
            THEN RAISE EXCEPTION 'CRM_ROW_COLUMN_INVALID'; END IF;
            SELECT string_agg(format('%I=r.%I',key,key),',' ORDER BY key) INTO v_set FROM jsonb_object_keys(v_values) AS k(key);
            EXECUTE format('UPDATE public.deal_products AS t SET %s FROM jsonb_populate_record(NULL::public.deal_products,$1) AS r WHERE t.id=$2 AND t.deal_id=$3 AND t.organization_id=$4 RETURNING to_jsonb(t)',v_set)
              INTO v_row USING v_values,v_id,p_deal,p_org;
        END IF;
        v_result:=v_result||jsonb_build_array(v_row);
    END LOOP;
    RETURN jsonb_build_object('success',true,'items',v_result,'processed',jsonb_array_length(p_payload));
END;
$$;
REVOKE ALL ON FUNCTION public.crm_mutate_deal_products(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_mutate_deal_products(uuid,uuid,uuid,text,jsonb) TO service_role;

-- Scope status mutations to the current authoritative role and owner. Financial
-- state changes remain at the existing status vocabulary, not a new state machine.
CREATE OR REPLACE FUNCTION public.crm_update_sales_state(p_org uuid,p_actor uuid,p_id uuid,p_kind text,p_updates jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_role text; v_order public.sales_orders%ROWTYPE; v_order_id uuid; v_set text; v_row jsonb;
BEGIN
    v_role:=crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
    IF jsonb_typeof(p_updates) IS DISTINCT FROM 'object' OR p_updates='{}'::jsonb THEN RAISE EXCEPTION 'CRM_SALES_STATE_INVALID'; END IF;
    IF p_kind='installment' THEN
      SELECT sales_order_id INTO v_order_id FROM public.sales_order_installments WHERE id=p_id AND organization_id=p_org;
      IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_SALES_DENIED'; END IF;
    ELSIF p_kind='order' THEN v_order_id:=p_id;
    ELSE RAISE EXCEPTION 'CRM_SALES_STATE_INVALID'; END IF;
    SELECT * INTO v_order FROM public.sales_orders WHERE id=v_order_id AND organization_id=p_org FOR UPDATE;
    IF NOT FOUND OR (v_role='vendedor' AND NOT EXISTS(SELECT 1 FROM public.deals WHERE id=v_order.deal_id AND organization_id=p_org AND owner_id=p_actor))
       OR (v_order.deal_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.deals WHERE id=v_order.deal_id AND organization_id=p_org)) THEN
      RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_SALES_DENIED';
    END IF;
    IF p_kind='installment' THEN
      IF p_updates-'status'<>'{}'::jsonb OR coalesce(p_updates->>'status','') NOT IN ('pending','paid','cancelled','overdue') THEN RAISE EXCEPTION 'CRM_SALES_STATE_INVALID'; END IF;
      UPDATE public.sales_order_installments AS i SET status=p_updates->>'status' WHERE id=p_id AND sales_order_id=v_order_id AND organization_id=p_org RETURNING to_jsonb(i) INTO v_row;
    ELSE
      IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_updates) AS k(key) WHERE k.key NOT IN ('status','payment_status','commission_status','billed_at','shipped_at','delivered_at'))
         OR (p_updates?'status' AND coalesce(p_updates->>'status','') NOT IN ('pedido_gerado','nf_emitida','entregue','cliente_pagou','distribuidor_pagou','comissao_paga'))
         OR (p_updates?'payment_status' AND coalesce(p_updates->>'payment_status','') NOT IN ('pending','paid','partial'))
         OR (p_updates?'commission_status' AND coalesce(p_updates->>'commission_status','') NOT IN ('pending','paid'))
      THEN RAISE EXCEPTION 'CRM_SALES_STATE_INVALID'; END IF;
      -- Dates are generated by the server rather than accepted from browser.
      -- Preserve previously recorded timestamps.
      IF p_updates?'billed_at' THEN p_updates:=p_updates||jsonb_build_object('billed_at',coalesce(v_order.billed_at,now())); END IF;
      IF p_updates?'shipped_at' THEN p_updates:=p_updates||jsonb_build_object('shipped_at',coalesce(v_order.shipped_at,now())); END IF;
      IF p_updates?'delivered_at' THEN p_updates:=p_updates||jsonb_build_object('delivered_at',coalesce(v_order.delivered_at,now())); END IF;
      SELECT string_agg(format('%I=r.%I',key,key),',' ORDER BY key) INTO v_set FROM jsonb_object_keys(p_updates) AS k(key);
      EXECUTE format('UPDATE public.sales_orders AS t SET %s FROM jsonb_populate_record(NULL::public.sales_orders,$1) AS r WHERE t.id=$2 AND t.organization_id=$3 RETURNING to_jsonb(t)',v_set)
        INTO v_row USING p_updates,p_id,p_org;
    END IF;
    IF v_row IS NULL THEN RAISE EXCEPTION 'CRM_SALES_STATE_INVALID'; END IF;
    RETURN v_row;
END;
$$;
REVOKE ALL ON FUNCTION public.crm_update_sales_state(uuid,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_update_sales_state(uuid,uuid,uuid,text,jsonb) TO service_role;


-- Commission settlement uses the existing application calculator on a
-- database snapshot. Verify the exact calculation inputs again under locks.
CREATE TABLE IF NOT EXISTS crm_internal.commission_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL,
 deal_id uuid NOT NULL, actor_id uuid NOT NULL, from_status text NOT NULL,
 to_status text NOT NULL, previous_value numeric, next_value numeric,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE crm_internal.commission_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON crm_internal.commission_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON crm_internal.commission_events TO service_role;

CREATE OR REPLACE FUNCTION public.crm_commission_snapshot(p_org uuid,p_actor uuid,p_deal uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d public.deals%ROWTYPE; products jsonb; rules jsonb; snapshot jsonb;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager']);
 SELECT * INTO d FROM public.deals WHERE id=p_deal AND organization_id=p_org AND stage='won' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_COMMISSION_DEAL_DENIED'; END IF;
 SELECT to_jsonb(p)->'commission_rules' INTO rules FROM public.profiles p WHERE id=d.owner_id AND organization_id=p_org FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'CRM_COMMISSION_OWNER_INVALID'; END IF;
 PERFORM 1 FROM public.deal_products WHERE deal_id=p_deal ORDER BY id FOR SHARE;
 IF EXISTS(SELECT 1 FROM public.deal_products WHERE deal_id=p_deal AND organization_id IS DISTINCT FROM p_org)
 THEN RAISE EXCEPTION 'CRM_COMMISSION_PRODUCT_INVALID'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'organization_id',p.organization_id,
 'quantity',p.quantity,'unit_price',p.unit_price,'cost',p.cost,'category',p.category,'pricing_model',p.pricing_model) ORDER BY p.id),'[]'::jsonb)
 INTO products FROM public.deal_products p WHERE p.deal_id=p_deal AND p.organization_id=p_org;
 snapshot:=jsonb_build_object('deal',jsonb_build_object('id',d.id,'organization_id',p_org,'owner_id',d.owner_id,
 'commission_deduction',d.commission_deduction,'is_new_client',to_jsonb(d)->'is_new_client','deal_products',products),
 'rules',rules,'status',coalesce(d.commission_status,'pending'),'value',d.commission_value_final,'paid_at',d.commission_paid_at);
 RETURN snapshot||jsonb_build_object('token',encode(sha256(convert_to(snapshot::text,'UTF8')),'hex'));
END;
$$;
REVOKE ALL ON FUNCTION public.crm_commission_snapshot(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_commission_snapshot(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_commit_commission(p_org uuid,p_actor uuid,p_deal uuid,p_token text,p_target text,p_value numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE snapshot jsonb; previous_status text; previous_value numeric; paid_at timestamptz;
BEGIN
 IF p_target IS NULL OR p_target NOT IN ('paid','pending') THEN RAISE EXCEPTION 'CRM_COMMISSION_INVALID'; END IF;
 snapshot:=public.crm_commission_snapshot(p_org,p_actor,p_deal);
 IF p_token IS DISTINCT FROM snapshot->>'token' THEN RAISE EXCEPTION 'CRM_COMMISSION_STALE'; END IF;
 previous_status:=snapshot->>'status'; previous_value:=(snapshot->>'value')::numeric;
 IF previous_status NOT IN ('paid','pending') THEN RAISE EXCEPTION 'CRM_COMMISSION_INVALID'; END IF;
 IF previous_status=p_target THEN
   IF p_target='paid' AND (previous_value IS NULL OR previous_value::text IN ('NaN','Infinity','-Infinity'))
   THEN RAISE EXCEPTION 'CRM_COMMISSION_HISTORY_INVALID'; END IF;
   RETURN jsonb_build_object('success',true,'replayed',true,'status',previous_status,'value',previous_value,'paid_at',snapshot->'paid_at');
 END IF;
 IF p_target='paid' THEN
   IF p_value IS NULL OR p_value::text IN ('NaN','Infinity','-Infinity') OR jsonb_array_length(snapshot->'deal'->'deal_products')=0
   THEN RAISE EXCEPTION 'CRM_COMMISSION_INVALID'; END IF;
   paid_at:=now();
 ELSE
   IF p_value IS NOT NULL THEN RAISE EXCEPTION 'CRM_COMMISSION_INVALID'; END IF;
   paid_at:=NULL;
 END IF;
 UPDATE public.deals SET commission_status=p_target,commission_paid_at=paid_at,commission_value_final=p_value WHERE id=p_deal AND organization_id=p_org;
 INSERT INTO crm_internal.commission_events(organization_id,deal_id,actor_id,from_status,to_status,previous_value,next_value)
 VALUES(p_org,p_deal,p_actor,previous_status,p_target,previous_value,p_value);
 RETURN jsonb_build_object('success',true,'replayed',false,'status',p_target,'value',p_value,'paid_at',paid_at);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_commit_commission(uuid,uuid,uuid,text,text,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_commit_commission(uuid,uuid,uuid,text,text,numeric) TO service_role;


-- Inspect the actual FK graph, not just the synthetic list of dependents.
-- A locked parent blocks new referencing FK inserts. Never cascade history.
CREATE OR REPLACE FUNCTION crm_internal.has_external_reference(p_table regclass,p_id uuid,p_allowed regclass[])
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE f record; found_reference boolean;
BEGIN
 IF p_table NOT IN ('public.accounts'::regclass,'public.deals'::regclass,'public.sales_orders'::regclass,'public.documents'::regclass)
 THEN RAISE EXCEPTION 'CRM_REFERENCE_TARGET_INVALID'; END IF;
 FOR f IN SELECT c.conrelid::regclass AS child,c.conkey,c.confkey,a.attname AS child_column,b.attname AS parent_column
    FROM pg_catalog.pg_constraint c
    LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
    LEFT JOIN pg_catalog.pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=c.confkey[1]
    WHERE c.contype='f' AND c.confrelid=p_table
      AND NOT(c.conrelid::regclass=ANY(p_allowed))
 LOOP
   IF cardinality(f.conkey)<>1 OR cardinality(f.confkey)<>1 OR f.parent_column<>'id' OR f.child_column IS NULL THEN
     RAISE EXCEPTION 'CRM_REFERENCE_REVIEW';
   END IF;
   EXECUTE format('SELECT EXISTS(SELECT 1 FROM %s WHERE %I=$1)',f.child,f.child_column) INTO found_reference USING p_id;
   IF found_reference THEN RETURN true; END IF;
 END LOOP;
 RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION crm_internal.has_external_reference(regclass,uuid,regclass[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION crm_internal.has_external_reference(regclass,uuid,regclass[]) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_delete_draft_order(p_org uuid,p_actor uuid,p_order uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE o public.sales_orders%ROWTYPE; d public.deals%ROWTYPE; deal_id_value uuid;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager']);
 SELECT deal_id INTO deal_id_value FROM public.sales_orders WHERE id=p_order AND organization_id=p_org;
 IF NOT FOUND OR deal_id_value IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_SALES_DENIED'; END IF;
 d:=crm_internal.lock_owned_deal(p_org,p_actor,deal_id_value,false);
 SELECT * INTO o FROM public.sales_orders WHERE id=p_order AND organization_id=p_org AND deal_id=deal_id_value FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_SALES_DENIED'; END IF;
 IF d.stage='won' OR EXISTS(SELECT 1 FROM crm_internal.commercial_transaction_receipts WHERE organization_id=p_org AND operation='deal_closure' AND source_id=deal_id_value)
 OR coalesce(o.status,'') NOT IN ('pending','pedido_gerado') OR coalesce(o.payment_status,'pending')<>'pending'
 OR coalesce(o.commission_status,'pending')<>'pending' OR nullif(o.invoice_url,'') IS NOT NULL
 OR nullif(o.tax_invoice_number,'') IS NOT NULL OR o.billed_at IS NOT NULL OR o.shipped_at IS NOT NULL OR o.delivered_at IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.sales_order_installments WHERE sales_order_id=p_order)
 OR EXISTS(SELECT 1 FROM public.sales_order_items WHERE sales_order_id=p_order AND organization_id IS DISTINCT FROM p_org)
 OR crm_internal.has_external_reference('public.sales_orders'::regclass,p_order,ARRAY['public.sales_order_items'::regclass,'public.sales_order_installments'::regclass])
 THEN RAISE EXCEPTION 'CRM_ORDER_HISTORY_PROTECTED'; END IF;
 DELETE FROM public.sales_orders WHERE id=p_order AND organization_id=p_org;
 RETURN jsonb_build_object('success',true,'id',p_order);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_delete_draft_order(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_delete_draft_order(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_delete_draft_proposal(p_org uuid,p_actor uuid,p_proposal uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE role_value text; p public.proposals%ROWTYPE; deal_id_value uuid; d public.deals%ROWTYPE; j jsonb;
BEGIN
 role_value:=crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
 SELECT deal_id INTO deal_id_value FROM public.proposals WHERE id=p_proposal AND organization_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_PROPOSAL_DENIED'; END IF;
 IF deal_id_value IS NOT NULL THEN
   d:=crm_internal.lock_owned_deal(p_org,p_actor,deal_id_value,false);
   IF d.stage='won' OR EXISTS(SELECT 1 FROM public.sales_orders WHERE deal_id=deal_id_value AND organization_id=p_org)
   THEN RAISE EXCEPTION 'CRM_PROPOSAL_HISTORY_PROTECTED'; END IF;
 END IF;
 SELECT * INTO p FROM public.proposals WHERE id=p_proposal AND organization_id=p_org AND deal_id IS NOT DISTINCT FROM deal_id_value FOR UPDATE;
 IF NOT FOUND OR (deal_id_value IS NULL AND role_value='vendedor' AND p.created_by::text IS DISTINCT FROM p_actor::text)
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_PROPOSAL_DENIED'; END IF;
 j:=to_jsonb(p);
 IF p.status IS DISTINCT FROM 'draft' OR nullif(j->>'sent_at','') IS NOT NULL OR nullif(j->>'viewed_at','') IS NOT NULL
 OR nullif(j->>'signed_at','') IS NOT NULL OR coalesce(j->>'interaction_status','draft')<>'draft' OR EXISTS(SELECT 1 FROM public.proposal_signatures WHERE proposal_id=p_proposal)
 OR EXISTS(SELECT 1 FROM public.contracts WHERE proposal_id=p_proposal)
 OR EXISTS(SELECT 1 FROM public.proposal_versions pv WHERE proposal_id=p_proposal AND to_jsonb(pv)->>'organization_id' IS NOT NULL AND to_jsonb(pv)->>'organization_id' IS DISTINCT FROM p_org::text)
 THEN RAISE EXCEPTION 'CRM_PROPOSAL_HISTORY_PROTECTED'; END IF;
 DELETE FROM public.proposals WHERE id=p_proposal AND organization_id=p_org;
 RETURN jsonb_build_object('success',true,'id',p_proposal);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_delete_draft_proposal(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_delete_draft_proposal(uuid,uuid,uuid) TO service_role;

-- Storage operations cannot join a PostgreSQL transaction. Detach first and
-- retain a private cleanup receipt so a physical removal failure is visible.
CREATE TABLE IF NOT EXISTS crm_internal.document_cleanup_receipts (
 organization_id uuid NOT NULL, document_id uuid NOT NULL, actor_id uuid NOT NULL,
 file_path text NOT NULL, detached_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz,
 PRIMARY KEY(organization_id,document_id)
);
ALTER TABLE crm_internal.document_cleanup_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON crm_internal.document_cleanup_receipts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON crm_internal.document_cleanup_receipts TO service_role;

CREATE OR REPLACE FUNCTION public.crm_detach_document_atomic(p_org uuid,p_actor uuid,p_doc uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE role_value text; doc public.documents%ROWTYPE; entity_type_value text; entity_value uuid;
 d public.deals%ROWTYPE; receipt crm_internal.document_cleanup_receipts%ROWTYPE; prefix text;
BEGIN
 role_value:=crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
 SELECT entity_type,entity_id INTO entity_type_value,entity_value FROM public.documents WHERE id=p_doc AND organization_id=p_org;
 IF NOT FOUND THEN
   SELECT * INTO receipt FROM crm_internal.document_cleanup_receipts WHERE organization_id=p_org AND document_id=p_doc FOR UPDATE;
   IF NOT FOUND OR (role_value='vendedor' AND receipt.actor_id IS DISTINCT FROM p_actor)
   THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DOCUMENT_DENIED'; END IF;
   IF receipt.removed_at IS NULL AND (EXISTS(SELECT 1 FROM public.documents WHERE file_path=receipt.file_path)
   OR EXISTS(SELECT 1 FROM public.sales_orders WHERE invoice_url=receipt.file_path))
   THEN RAISE EXCEPTION 'CRM_DOCUMENT_SHARED_PATH'; END IF;
   RETURN jsonb_build_object('success',true,'file_path',receipt.file_path,'removed',receipt.removed_at IS NOT NULL);
 END IF;
 IF entity_type_value='deal' THEN
   d:=crm_internal.lock_owned_deal(p_org,p_actor,entity_value,false);
   IF d.stage='won' OR EXISTS(SELECT 1 FROM public.sales_orders WHERE deal_id=entity_value AND organization_id=p_org)
   OR EXISTS(SELECT 1 FROM crm_internal.commercial_transaction_receipts WHERE organization_id=p_org AND operation='deal_closure' AND result->>'evidence_id'=p_doc::text)
   THEN RAISE EXCEPTION 'CRM_DOCUMENT_HISTORY_PROTECTED'; END IF;
 ELSIF entity_type_value='account' THEN
   PERFORM 1 FROM public.accounts WHERE id=entity_value AND organization_id=p_org FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DOCUMENT_DENIED'; END IF;
 ELSE
   RAISE EXCEPTION 'CRM_DOCUMENT_PARENT_REVIEW';
 END IF;
 SELECT * INTO doc FROM public.documents WHERE id=p_doc AND organization_id=p_org AND entity_type=entity_type_value AND entity_id=entity_value FOR UPDATE;
 IF NOT FOUND OR (entity_type_value='account' AND role_value='vendedor' AND doc.created_by IS DISTINCT FROM p_actor)
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DOCUMENT_DENIED'; END IF;
 prefix:=p_org::text||'/'||entity_type_value||'/'||entity_value::text||'/';
 IF doc.file_path IS NULL OR left(doc.file_path,length(prefix))<>prefix
 OR split_part(doc.file_path,'/',4)='' OR array_length(string_to_array(doc.file_path,'/'),1)<>4
 OR split_part(doc.file_path,'/',4) IN ('.','..') OR position(chr(92) in doc.file_path)>0
 OR crm_internal.has_external_reference('public.documents'::regclass,p_doc,ARRAY[]::regclass[])
 OR nullif(to_jsonb(doc)->>'quote_id','') IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.documents WHERE file_path=doc.file_path AND id<>p_doc)
 OR EXISTS(SELECT 1 FROM public.sales_orders WHERE invoice_url=doc.file_path)
 THEN RAISE EXCEPTION 'CRM_DOCUMENT_SHARED_PATH'; END IF;
 INSERT INTO crm_internal.document_cleanup_receipts(organization_id,document_id,actor_id,file_path)
 VALUES(p_org,p_doc,p_actor,doc.file_path);
 DELETE FROM public.documents WHERE id=p_doc AND organization_id=p_org;
 RETURN jsonb_build_object('success',true,'file_path',doc.file_path,'removed',false);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_detach_document_atomic(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_detach_document_atomic(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_ack_document_cleanup(p_org uuid,p_actor uuid,p_doc uuid,p_path text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE role_value text; receipt crm_internal.document_cleanup_receipts%ROWTYPE;
BEGIN
 role_value:=crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
 SELECT * INTO receipt FROM crm_internal.document_cleanup_receipts WHERE organization_id=p_org AND document_id=p_doc FOR UPDATE;
 IF NOT FOUND OR receipt.file_path IS DISTINCT FROM p_path OR (role_value='vendedor' AND receipt.actor_id IS DISTINCT FROM p_actor)
 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DOCUMENT_DENIED'; END IF;
 IF EXISTS(SELECT 1 FROM public.documents WHERE file_path=p_path) OR EXISTS(SELECT 1 FROM public.sales_orders WHERE invoice_url=p_path)
 THEN RAISE EXCEPTION 'CRM_DOCUMENT_SHARED_PATH'; END IF;
 UPDATE crm_internal.document_cleanup_receipts SET removed_at=coalesce(removed_at,now()) WHERE organization_id=p_org AND document_id=p_doc;
 RETURN jsonb_build_object('success',true);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_ack_document_cleanup(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_ack_document_cleanup(uuid,uuid,uuid,text) TO service_role;


-- Protect existing history and lock the parent before checking all inbound FKs.
CREATE OR REPLACE FUNCTION public.crm_delete_empty_record(p_org uuid,p_actor uuid,p_kind text,p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d public.deals%ROWTYPE;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager']);
 IF p_kind='deal' THEN
   d:=crm_internal.lock_owned_deal(p_org,p_actor,p_id,false);
   IF d.stage IN ('won','lost') OR d.won_at IS NOT NULL OR d.lost_at IS NOT NULL
    OR EXISTS(SELECT 1 FROM crm_internal.commercial_transaction_receipts WHERE organization_id=p_org
       AND (source_id=p_id OR result->>'deal_id'=p_id::text))
    OR EXISTS(SELECT 1 FROM public.documents WHERE entity_type='deal' AND entity_id=p_id)
    OR crm_internal.has_external_reference('public.deals'::regclass,p_id,ARRAY[]::regclass[])
   THEN RAISE EXCEPTION 'CRM_RECORD_HISTORY_PROTECTED'; END IF;
   DELETE FROM public.deals WHERE id=p_id AND organization_id=p_org;
 ELSIF p_kind='account' THEN
   PERFORM 1 FROM public.accounts WHERE id=p_id AND organization_id=p_org FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_RECORD_DENIED'; END IF;
   IF EXISTS(SELECT 1 FROM public.documents WHERE entity_type='account' AND entity_id=p_id)
    OR EXISTS(SELECT 1 FROM crm_internal.commercial_transaction_receipts WHERE organization_id=p_org AND result->>'account_id'=p_id::text)
    OR crm_internal.has_external_reference('public.accounts'::regclass,p_id,ARRAY[]::regclass[])
   THEN RAISE EXCEPTION 'CRM_RECORD_HISTORY_PROTECTED'; END IF;
   DELETE FROM public.accounts WHERE id=p_id AND organization_id=p_org;
 ELSE RAISE EXCEPTION 'CRM_RECORD_DENIED'; END IF;
 RETURN jsonb_build_object('success',true,'id',p_id);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_delete_empty_record(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_delete_empty_record(uuid,uuid,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_update_deal_atomic(p_org uuid,p_actor uuid,p_deal uuid,p_updates jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE d public.deals%ROWTYPE; r text; v_payload jsonb; v_set text; v_result jsonb; v_owner text; v_stage text;
BEGIN
 r:=crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
 d:=crm_internal.lock_owned_deal(p_org,p_actor,p_deal,false);
 IF jsonb_typeof(p_updates) IS DISTINCT FROM 'object' OR p_updates='{}'::jsonb OR EXISTS(
   SELECT 1 FROM jsonb_object_keys(p_updates) k(key) WHERE k.key NOT IN ('title','account_id','owner_id','owner','company','value','stage',
    'probability','expected_close_date','description','loss_reason','health_score','health_trend','risk_factors','tags','billing_type',
    'distributor_id','distributor_contact_id','manufacturer_contact_id','supplier_id','client_contact_id','lead_source','next_step',
    'commission_deduction','custom_fields','client_contact_role','client_contact_notes','distributor_contact_role','distributor_contact_notes',
    'manufacturer_contact_role','manufacturer_contact_notes','client_contact_last_interaction','distributor_contact_last_interaction','manufacturer_contact_last_interaction'))
 THEN RAISE EXCEPTION 'CRM_DEAL_UPDATE_INVALID'; END IF;
 v_payload:=p_updates-'owner';
 IF v_payload?'owner_id' THEN
   IF r='vendedor' AND (v_payload->>'owner_id')::uuid IS DISTINCT FROM p_actor
   THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DEAL_DENIED'; END IF;
   SELECT full_name INTO v_owner FROM public.profiles WHERE id=(v_payload->>'owner_id')::uuid AND organization_id=p_org AND status='active' FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'CRM_DEAL_OWNER_INVALID'; END IF;
   v_payload:=v_payload||jsonb_build_object('owner',v_owner);
 END IF;
 IF (v_payload?'title' AND nullif(btrim(v_payload->>'title'),'') IS NULL)
 OR (v_payload?'company' AND nullif(btrim(v_payload->>'company'),'') IS NULL)
 THEN RAISE EXCEPTION 'CRM_DEAL_UPDATE_INVALID'; END IF;
 IF v_payload?'value' AND (v_payload->>'value' IS NULL OR (v_payload->>'value')::numeric<0 OR v_payload->>'value' IN ('NaN','Infinity','-Infinity'))
 OR v_payload?'probability' AND (v_payload->>'probability' IS NULL OR (v_payload->>'probability')::numeric NOT BETWEEN 0 AND 100)
 OR v_payload?'commission_deduction' AND (v_payload->>'commission_deduction' IS NULL OR (v_payload->>'commission_deduction')::numeric NOT BETWEEN 0 AND 100)
 THEN RAISE EXCEPTION 'CRM_DEAL_UPDATE_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['account_id','distributor_id','supplier_id']) AS k(key) WHERE v_payload->>k.key IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=(v_payload->>k.key)::uuid AND organization_id=p_org))
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['client_contact_id','distributor_contact_id','manufacturer_contact_id']) AS k(key) WHERE v_payload->>k.key IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM public.account_contacts WHERE id=(v_payload->>k.key)::uuid AND organization_id=p_org))
 THEN RAISE EXCEPTION 'CRM_DEAL_ACCOUNT_INVALID'; END IF;
 -- Equal values supplied by a full edit form are harmless; protected fields
 -- may not change once the sale exists. Preserve current financial snapshot.
 IF d.stage='won' OR EXISTS(SELECT 1 FROM public.sales_orders WHERE deal_id=p_deal AND organization_id=p_org)
 OR EXISTS(SELECT 1 FROM crm_internal.commercial_transaction_receipts WHERE organization_id=p_org AND operation='deal_closure' AND source_id=p_deal)
 THEN
   IF EXISTS(SELECT 1 FROM jsonb_each(v_payload) AS k(key,val)
     WHERE k.key IN ('owner_id','account_id','company','value','stage','probability','billing_type','distributor_id','supplier_id','commission_deduction')
       AND (to_jsonb(d)->k.key) IS DISTINCT FROM k.val)
   THEN RAISE EXCEPTION 'CRM_DEAL_FINANCIAL_FROZEN'; END IF;
   v_payload:=v_payload-ARRAY['owner_id','owner','account_id','company','value','stage','probability','billing_type','distributor_id','supplier_id','commission_deduction'];
 END IF;
 IF v_payload?'stage' THEN
   v_stage:=v_payload->>'stage';
   IF nullif(btrim(v_stage),'') IS NULL OR length(v_stage)>100 OR v_stage='won' THEN RAISE EXCEPTION 'CRM_DEAL_UPDATE_INVALID'; END IF;
   IF v_stage='lost' THEN v_payload:=v_payload||jsonb_build_object('probability',0,'lost_at',coalesce(d.lost_at,now()));
   ELSIF d.stage='lost' THEN v_payload:=v_payload||jsonb_build_object('lost_at',NULL); END IF;
 END IF;
 IF v_payload='{}'::jsonb THEN RETURN to_jsonb(d); END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(v_payload) AS k(key) WHERE NOT EXISTS(
   SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid='public.deals'::regclass AND a.attname=k.key AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated='' AND a.attidentity=''))
 THEN RAISE EXCEPTION 'CRM_ROW_COLUMN_INVALID'; END IF;
 SELECT string_agg(format('%I=r.%I',key,key),',' ORDER BY key) INTO v_set FROM jsonb_object_keys(v_payload) AS k(key);
 EXECUTE format('UPDATE public.deals AS t SET %s FROM jsonb_populate_record(NULL::public.deals,$1) AS r WHERE t.id=$2 AND t.organization_id=$3 RETURNING to_jsonb(t)',v_set)
 INTO v_result USING v_payload,p_deal,p_org;
 IF v_result IS NULL THEN RAISE EXCEPTION 'CRM_DEAL_UPDATE_INVALID'; END IF;
 RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.crm_update_deal_atomic(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_update_deal_atomic(uuid,uuid,uuid,jsonb) TO service_role;

-- Commercial writes have migrated to authenticated server actions. Do not let
-- an ordinary Data API token bypass owner, stage, document and receipt checks.
-- Candidate only: exact browser and API QA, external client review required.
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.deals,public.deal_products,
 public.sales_orders,public.sales_order_items,public.sales_order_installments,public.documents,public.proposals,public.accounts
 FROM PUBLIC,anon,authenticated;


-- Deployed scenarios belong to the user, not a fictitious tenant column.
CREATE OR REPLACE FUNCTION public.crm_save_personal_scenario(p_org uuid,p_actor uuid,p_fields jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE payload jsonb; columns_list text; saved jsonb;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor','support']);
 IF jsonb_typeof(p_fields) IS DISTINCT FROM 'object' OR nullif(btrim(p_fields->>'name'),'') IS NULL OR EXISTS(
   SELECT 1 FROM jsonb_object_keys(p_fields) AS k(key) WHERE k.key NOT IN ('name','fixed_costs','variable_costs','desired_margin','headcount',
   'staff','quarterly_percentages','payroll_tax','revenue_goal','input_goal_value','goal_mode'))
 THEN RAISE EXCEPTION 'CRM_GOALS_SCENARIO_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['desired_margin','headcount','payroll_tax','revenue_goal','input_goal_value']) AS k(key)
   WHERE p_fields?k.key AND (jsonb_typeof(p_fields->k.key) IS DISTINCT FROM 'number' OR (p_fields->>k.key)::numeric<0))
 THEN RAISE EXCEPTION 'CRM_GOALS_SCENARIO_INVALID'; END IF;
 payload:=p_fields||jsonb_build_object('user_id',p_actor);
 IF EXISTS(SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid='public.scenarios'::regclass AND attname='organization_id' AND NOT attisdropped)
 THEN payload:=payload||jsonb_build_object('organization_id',p_org); END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(payload) AS k(key) WHERE NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a
    WHERE a.attrelid='public.scenarios'::regclass AND a.attname=k.key AND a.attnum>0 AND NOT a.attisdropped))
 THEN RAISE EXCEPTION 'CRM_GOALS_SCENARIO_INVALID'; END IF;
 SELECT string_agg(format('%I',key),',' ORDER BY key) INTO columns_list FROM jsonb_object_keys(payload) AS k(key);
 EXECUTE format('INSERT INTO public.scenarios AS t (%s) SELECT %s FROM jsonb_populate_record(NULL::public.scenarios,$1) RETURNING to_jsonb(t)',columns_list,columns_list)
 INTO saved USING payload;
 RETURN saved;
END;
$$;
REVOKE ALL ON FUNCTION public.crm_save_personal_scenario(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_save_personal_scenario(uuid,uuid,jsonb) TO service_role;

-- Attach metadata while holding the same parent lock used by deletion.
CREATE OR REPLACE FUNCTION public.crm_attach_document(p_org uuid,p_actor uuid,p_type text,p_entity uuid,p_doc jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE prefix text; d public.deals%ROWTYPE; saved public.documents%ROWTYPE;
BEGIN
 PERFORM crm_internal.require_commercial_actor(p_org,p_actor,ARRAY['admin','manager','vendedor']);
 IF p_type='deal' THEN d:=crm_internal.lock_owned_deal(p_org,p_actor,p_entity,false);
 ELSIF p_type='account' THEN
   PERFORM 1 FROM public.accounts WHERE id=p_entity AND organization_id=p_org FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='CRM_DOCUMENT_DENIED'; END IF;
 ELSE RAISE EXCEPTION 'CRM_DOCUMENT_PARENT_REVIEW'; END IF;
 prefix:=p_org::text||'/'||p_type||'/'||p_entity::text||'/';
 IF jsonb_typeof(p_doc) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_doc) AS k(key)
   WHERE k.key NOT IN ('name','description','file_path','file_type','file_size','category'))
 OR nullif(btrim(p_doc->>'name'),'') IS NULL OR length(p_doc->>'name')>512
 OR p_doc->>'file_path' IS NULL OR left(p_doc->>'file_path',length(prefix))<>prefix
 OR array_length(string_to_array(p_doc->>'file_path','/'),1)<>4
 OR split_part(p_doc->>'file_path','/',4) !~ '^[0-9a-f-]{36}-[A-Za-z0-9._-]+$'
 OR (p_doc->>'file_size')::bigint IS NULL OR (p_doc->>'file_size')::bigint NOT BETWEEN 1 AND 26214400
 OR nullif(p_doc->>'file_type','') IS NULL
 OR EXISTS(SELECT 1 FROM public.documents WHERE file_path=p_doc->>'file_path')
 OR EXISTS(SELECT 1 FROM crm_internal.document_cleanup_receipts WHERE file_path=p_doc->>'file_path')
 THEN RAISE EXCEPTION 'CRM_DOCUMENT_LINK_INVALID'; END IF;
 INSERT INTO public.documents(organization_id,entity_type,entity_id,created_by,name,description,file_path,file_type,file_size,category)
 VALUES(p_org,p_type,p_entity,p_actor,p_doc->>'name',p_doc->>'description',p_doc->>'file_path',p_doc->>'file_type',(p_doc->>'file_size')::bigint,coalesce(p_doc->>'category','outro'))
 RETURNING * INTO saved;
 RETURN to_jsonb(saved);
END;
$$;
REVOKE ALL ON FUNCTION public.crm_attach_document(uuid,uuid,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_attach_document(uuid,uuid,text,uuid,jsonb) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
