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
-- Optional business columns used by the actual product editor.
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS commission_status text DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS commission_paid_at timestamptz, ADD COLUMN IF NOT EXISTS commission_value_final numeric;
ALTER TABLE public.deal_products ADD COLUMN IF NOT EXISTS is_usd boolean DEFAULT false,
    ADD COLUMN IF NOT EXISTS usd_cost numeric, ADD COLUMN IF NOT EXISTS exchange_rate numeric,
    ADD COLUMN IF NOT EXISTS manufacturer text, ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS distributor_branch_id uuid, ADD COLUMN IF NOT EXISTS distributor_cnpj text,
    ADD COLUMN IF NOT EXISTS is_bid boolean DEFAULT false, ADD COLUMN IF NOT EXISTS bid_number text,
    ADD COLUMN IF NOT EXISTS bid_validity date;
COMMIT;
