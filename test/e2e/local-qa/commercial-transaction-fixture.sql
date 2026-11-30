-- Only synthetic QA schema extensions needed by the real transaction contract.
-- These are NOT production migrations.
BEGIN;
DO $guard$ BEGIN
    IF to_regnamespace('crm_qa_internal') IS NULL THEN RAISE EXCEPTION 'CRM_QA_REQUIRED'; END IF;
END $guard$;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS contact_name text, ADD COLUMN IF NOT EXISTS cnpj text,
    ADD COLUMN IF NOT EXISTS ie text, ADD COLUMN IF NOT EXISTS zip text, ADD COLUMN IF NOT EXISTS street text,
    ADD COLUMN IF NOT EXISTS number text, ADD COLUMN IF NOT EXISTS complement text, ADD COLUMN IF NOT EXISTS neighborhood text,
    ADD COLUMN IF NOT EXISTS city text, ADD COLUMN IF NOT EXISTS state text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS billing_type text DEFAULT 'direct';
ALTER TABLE public.deal_products ADD COLUMN IF NOT EXISTS sku text,
    ADD COLUMN IF NOT EXISTS distributor_id uuid REFERENCES public.accounts(id), ADD COLUMN IF NOT EXISTS margin numeric DEFAULT 0,
    ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE public.sales_orders ADD COLUMN IF NOT EXISTS billing_entity text,
    ADD COLUMN IF NOT EXISTS tax_invoice_number text, ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS commission_status text DEFAULT 'pending';
ALTER TABLE public.scenarios ADD COLUMN IF NOT EXISTS quarterly_percentages jsonb DEFAULT '{"q1":25,"q2":25,"q3":25,"q4":25}'::jsonb;
-- Match the observed hosted analysis field types.
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS health_trend text, ADD COLUMN IF NOT EXISTS risk_factors jsonb,
    ADD COLUMN IF NOT EXISTS last_analysis_at timestamptz;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS account_id uuid, ADD COLUMN IF NOT EXISTS lead_id uuid,
    ADD COLUMN IF NOT EXISTS company_name text, ADD COLUMN IF NOT EXISTS template_id text,
    ADD COLUMN IF NOT EXISTS content_json jsonb, ADD COLUMN IF NOT EXISTS products_json jsonb, ADD COLUMN IF NOT EXISTS terms text,
    ADD COLUMN IF NOT EXISTS public_token text UNIQUE DEFAULT md5(gen_random_uuid()::text),
    ADD COLUMN IF NOT EXISTS allow_signature boolean DEFAULT false, ADD COLUMN IF NOT EXISTS signature_required boolean DEFAULT false,
    ADD COLUMN IF NOT EXISTS sent_at timestamptz, ADD COLUMN IF NOT EXISTS viewed_at timestamptz, ADD COLUMN IF NOT EXISTS signed_at timestamptz;
ALTER TABLE public.proposals ADD COLUMN IF NOT EXISTS interaction_status text DEFAULT 'draft';
ALTER TABLE public.proposal_signatures ADD COLUMN IF NOT EXISTS signature_data text, ADD COLUMN IF NOT EXISTS signature_type text,
    ADD COLUMN IF NOT EXISTS signer_company text, ADD COLUMN IF NOT EXISTS signer_title text,
    ADD COLUMN IF NOT EXISTS signer_ip text, ADD COLUMN IF NOT EXISTS user_agent text,
    ADD COLUMN IF NOT EXISTS certificate_hash text UNIQUE, ADD COLUMN IF NOT EXISTS certificate_pdf_url text,
    ADD COLUMN IF NOT EXISTS is_valid boolean DEFAULT true, ADD COLUMN IF NOT EXISTS invalidated_at timestamptz,
    ADD COLUMN IF NOT EXISTS invalidated_reason text;
ALTER TABLE public.proposal_signatures ADD CONSTRAINT qa_signature_type CHECK(signature_type IN ('draw','type','upload'));
-- The hosted contacts table supports a standalone contact and LinkedIn field.
ALTER TABLE public.account_contacts ALTER COLUMN account_id DROP NOT NULL;
ALTER TABLE public.account_contacts ADD COLUMN IF NOT EXISTS linkedin text;
-- Optional business columns used by the actual product editor.
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS commission_status text DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS commission_paid_at timestamptz, ADD COLUMN IF NOT EXISTS commission_value_final numeric;
ALTER TABLE public.deal_products ADD COLUMN IF NOT EXISTS is_usd boolean DEFAULT false,
    ADD COLUMN IF NOT EXISTS usd_cost numeric, ADD COLUMN IF NOT EXISTS exchange_rate numeric,
    ADD COLUMN IF NOT EXISTS manufacturer text, ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS distributor_branch_id uuid, ADD COLUMN IF NOT EXISTS distributor_cnpj text,
    ADD COLUMN IF NOT EXISTS is_bid boolean DEFAULT false, ADD COLUMN IF NOT EXISTS bid_number text,
    ADD COLUMN IF NOT EXISTS bid_validity date;
-- Match actual production columns where the synthetic baseline was incomplete.
ALTER TABLE public.deal_products ALTER COLUMN billing_type SET DEFAULT 'indirect';
UPDATE public.deal_products SET billing_type='indirect' WHERE billing_type='one_time';
ALTER TABLE public.deal_products ADD COLUMN IF NOT EXISTS duration numeric, ADD COLUMN IF NOT EXISTS duration_unit text,
    ADD COLUMN IF NOT EXISTS notes text, ADD COLUMN IF NOT EXISTS tech_details text;
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS distributor_id uuid, ADD COLUMN IF NOT EXISTS supplier_id uuid,
    ADD COLUMN IF NOT EXISTS client_contact_id uuid, ADD COLUMN IF NOT EXISTS distributor_contact_id uuid,
    ADD COLUMN IF NOT EXISTS manufacturer_contact_id uuid, ADD COLUMN IF NOT EXISTS custom_fields jsonb;
ALTER TABLE public.scenarios ADD COLUMN IF NOT EXISTS fixed_costs jsonb, ADD COLUMN IF NOT EXISTS variable_costs jsonb,
    ADD COLUMN IF NOT EXISTS desired_margin numeric, ADD COLUMN IF NOT EXISTS headcount integer,
    ADD COLUMN IF NOT EXISTS staff jsonb, ADD COLUMN IF NOT EXISTS payroll_tax numeric,
    ADD COLUMN IF NOT EXISTS input_goal_value numeric, ADD COLUMN IF NOT EXISTS goal_mode text;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.documents(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS quote_id uuid REFERENCES public.deal_quotes(id) ON DELETE CASCADE;
-- Confirmed hosted automation definitions use legacy snake_case storage.
ALTER TABLE public.automations ADD COLUMN IF NOT EXISTS category text DEFAULT 'custom',
 ADD COLUMN IF NOT EXISTS conditions jsonb DEFAULT '[]'::jsonb,
 ADD COLUMN IF NOT EXISTS actions jsonb DEFAULT '[]'::jsonb,
 ADD COLUMN IF NOT EXISTS created_by uuid, ADD COLUMN IF NOT EXISTS execution_count integer DEFAULT 0,
 ADD COLUMN IF NOT EXISTS success_count integer DEFAULT 0, ADD COLUMN IF NOT EXISTS failure_count integer DEFAULT 0,
 ADD COLUMN IF NOT EXISTS last_run_at timestamptz;
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS source text DEFAULT 'manual';
GRANT SELECT,INSERT,UPDATE,DELETE ON public.automations TO authenticated;
-- Match the historical suggestion shape already installed in the CRM.
ALTER TABLE public.ai_activity_suggestions ADD COLUMN IF NOT EXISTS priority text DEFAULT 'medium',
 ADD COLUMN IF NOT EXISTS suggested_due_date date, ADD COLUMN IF NOT EXISTS reasoning text,
 ADD COLUMN IF NOT EXISTS accepted_activity_id uuid REFERENCES public.activities(id) ON DELETE SET NULL,
 ADD COLUMN IF NOT EXISTS expires_at timestamptz DEFAULT now()+interval '24 hours';
-- Reproduce the observed hosted Data API grants before testing their restriction.
-- This is only the isolated fixture; RLS remains enabled.
GRANT SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.deals,public.deal_products,
 public.sales_orders,public.sales_order_items,public.sales_order_installments,public.documents,public.proposals,public.accounts,public.account_contacts,public.account_branches,public.contracts TO authenticated;
GRANT SELECT ON public.contracts TO authenticated;
COMMIT;
