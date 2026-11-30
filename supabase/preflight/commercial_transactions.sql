-- Read-only schema rehearsal preflight; no customer rows, no DDL/DML.
-- A PASS proves presence of required columns, RLS and service grants; it is
-- not an exhaustive compatibility certificate or permission to deploy.
WITH required(table_name,columns) AS (
 VALUES
 ('accounts',ARRAY['id','organization_id','name','cnpj','ie','zip','street','number','complement','neighborhood','city','state','segment','status','tags','relationship_type','logo_url','payment_terms']),
 ('account_contacts',ARRAY['id','organization_id','account_id','name','email','mobile_phone','landline_phone','role','is_primary','linkedin']),
 ('account_branches',ARRAY['id','organization_id','account_id','name','zip','street','number','complement','neighborhood','city','state','cnpj','ie','payment_terms']),
 ('contact_suggestions',ARRAY['id','organization_id','status','name','email','phone','role','updated_at']),
 ('contact_blacklists',ARRAY['organization_id','email']),
 ('profiles',ARRAY['id','organization_id','role','status','full_name','commission_rules','monthly_goal','yearly_goal','quarterly_goals','updated_at']),
 ('leads',ARRAY['id','organization_id','company','contact_name','email','phone','interest','status','cnpj','ie','zip','street','number','complement','neighborhood','city','state']),
 ('deals',ARRAY['id','organization_id','account_id','owner_id','title','company','stage','value','probability','expected_close_date','owner','days_in_stage','won_at','lost_at','billing_type','commission_status','commission_paid_at','commission_value_final','commission_deduction','client_contact_id','distributor_contact_id','manufacturer_contact_id','health_score','health_trend','risk_factors','last_analysis_at']),
 ('deal_products',ARRAY['id','organization_id','deal_id','product_id','name','quantity','unit_price','cost','margin','category','pricing_model','billing_type','distributor_id','distributor_branch_id','parent_id','display_order','is_usd','exchange_rate','present_in_usd','is_optional']),
 ('products',ARRAY['id','organization_id']),
 ('documents',ARRAY['id','organization_id','entity_type','entity_id','category','name','file_path','file_type','file_size','created_by','description']),
 ('sales_orders',ARRAY['id','organization_id','deal_id','status','total_value','billing_entity','distributor_id','invoice_url','tax_invoice_number','billed_at','shipped_at','delivered_at','payment_status','commission_status']),
 ('sales_order_items',ARRAY['id','organization_id','sales_order_id','product_name','product_sku','quantity','unit_price','cost','margin']),
 ('sales_order_installments',ARRAY['id','organization_id','sales_order_id','amount','due_date','status']),
 ('activities',ARRAY['id','organization_id','deal_id','account_id','title','description','type','status','priority','assignedTo','dueDate','source','created_at']),
 ('ai_activity_suggestions',ARRAY['id','organization_id','deal_id','type','title','description','priority','suggested_due_date','reasoning','status','accepted_activity_id','created_at','expires_at']),
 ('automations',ARRAY['id','organization_id','name','description','category','trigger_type','trigger_config','action_type','action_config','conditions','actions','is_active','created_by','execution_count','success_count','failure_count','last_run_at','created_at','updated_at']),
 ('automation_logs',ARRAY['automation_id']),
 ('proposals',ARRAY['id','organization_id','deal_id','status','created_by','account_id','lead_id','customer_id','title','company_name','template_id','number','version','content_json','products_json','terms','subtotal','discount','total','valid_until','public_token','allow_signature','interaction_status','sent_at','viewed_at','signed_at','updated_at']),
 ('proposal_signatures',ARRAY['id','proposal_id','signature_data','signature_type','signer_name','signer_email','signer_company','signer_title','signer_ip','user_agent','certificate_hash','is_valid','signed_at','created_at']),
 ('proposal_versions',ARRAY['proposal_id']),
 ('contracts',ARRAY['id','organization_id','title','company_name','value','status','type','signer_name','signer_role','deal_id','proposal_id','content_json','signature_image','created_at','updated_at']),
 ('integrations',ARRAY['id','organization_id','name','provider','status','last_sync']),
 ('api_keys',ARRAY['id','organization_id','name','status','created_at']),
 ('webhooks',ARRAY['id','organization_id','url','events','status','created_at','last_triggered']),
 ('service_contracts',ARRAY['id','organization_id','account_id','deal_id','title','type','status','start_date','end_date','coverage_details']),
 ('customer_assets',ARRAY['id','organization_id','account_id','service_contract_id','type','manufacturer','name_model','status','warranty_expires_at']),
 ('scenarios',ARRAY['id','user_id','name','revenue_goal','quarterly_percentages'])
), sd_required(table_name,columns) AS (
 VALUES
 ('tickets',ARRAY['id','organization_id','ticket_number','account_id','service_contract_id','requester_user_id','assignee_user_id','subject','description','priority','status','created_at','updated_at']),
 ('ticket_comments',ARRAY['id','organization_id','ticket_id','author_user_id','body','visibility','created_at']),
 ('time_entries',ARRAY['id','organization_id','ticket_id','author_user_id','minutes','description','created_at']),
 ('ticket_events',ARRAY['id','organization_id','ticket_id','actor_user_id','event_type','detail','occurred_at']),
 ('ticket_attachments',ARRAY['id','organization_id','ticket_id','uploaded_by_user_id','object_key','filename','mime_type','file_size','created_at']),
 ('sla_pauses',ARRAY['organization_id','ticket_id','paused_at']),
 ('sla_events',ARRAY['organization_id','ticket_id','event_type','occurred_at']),
 ('ticket_sla_targets',ARRAY['ticket_id','organization_id','contract_id','first_response_at','update_at','resolution_at']),
 ('knowledge_articles',ARRAY['id','organization_id','account_id','author_user_id','title','status','visibility','revision']),
 ('ticket_knowledge',ARRAY['organization_id','ticket_id','article_id','associated_by_user_id']),
 ('status_transitions',ARRAY['from_status','to_status'])
), missing_sd AS (
 SELECT 'service_desk.'||r.table_name||'.'||c.column_name AS name
 FROM sd_required r CROSS JOIN LATERAL unnest(r.columns) c(column_name)
 LEFT JOIN information_schema.columns s ON s.table_schema='service_desk' AND s.table_name=r.table_name AND s.column_name=c.column_name
 WHERE s.column_name IS NULL
), missing AS (
 SELECT r.table_name||'.'||c.column_name AS name
 FROM required r CROSS JOIN LATERAL unnest(r.columns) c(column_name)
 LEFT JOIN information_schema.columns s ON s.table_schema='public' AND s.table_name=r.table_name AND s.column_name=c.column_name
 WHERE s.column_name IS NULL
), commercial AS (
 SELECT unnest(ARRAY['accounts','account_contacts','account_branches','deals','deal_products','documents','proposals','sales_orders','sales_order_items','sales_order_installments','contact_suggestions','contact_blacklists','proposal_signatures','contracts','automations','activities','integrations','api_keys','webhooks','service_contracts','customer_assets','ai_activity_suggestions']) AS table_name
), bad_acl AS (
 SELECT t.table_name FROM commercial t
 LEFT JOIN pg_catalog.pg_class c ON c.oid=to_regclass('public.'||t.table_name)
 WHERE c.oid IS NULL OR NOT c.relrowsecurity
    OR NOT coalesce(has_table_privilege('service_role',c.oid,'SELECT'),false)
    OR NOT coalesce(has_table_privilege('service_role',c.oid,'INSERT'),false)
    OR NOT coalesce(has_table_privilege('service_role',c.oid,'UPDATE'),false)
    OR NOT coalesce(has_table_privilege('service_role',c.oid,'DELETE'),false)
)
SELECT jsonb_build_object(
 'status',CASE WHEN NOT EXISTS(SELECT 1 FROM missing) AND NOT EXISTS(SELECT 1 FROM bad_acl) AND NOT EXISTS(SELECT 1 FROM missing_sd) AND to_regprocedure('service_desk.require_actor(uuid,uuid,boolean)') IS NOT NULL THEN 'READY_FOR_REHEARSAL' ELSE 'BLOCKED' END,
 'migration','20261129171349',
 'missing_columns',coalesce((SELECT jsonb_agg(name ORDER BY name) FROM missing),'[]'::jsonb),
 'commercial_rls_or_service_acl_failures',coalesce((SELECT jsonb_agg(table_name ORDER BY table_name) FROM bad_acl),'[]'::jsonb),
 'missing_service_desk_columns',coalesce((SELECT jsonb_agg(name ORDER BY name) FROM missing_sd),'[]'::jsonb),
 'scope','catalog_only',
 'release_authorized',false
);
