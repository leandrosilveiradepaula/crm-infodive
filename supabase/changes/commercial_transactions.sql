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
       OR nullif(btrim(v_lead.contact_name),'') IS NULL THEN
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
    SELECT * INTO v_scenario FROM public.scenarios WHERE id=p_scenario AND organization_id=p_org AND user_id=p_actor FOR SHARE;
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

NOTIFY pgrst,'reload schema';
COMMIT;
