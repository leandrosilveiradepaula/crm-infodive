-- DISPOSABLE TEST DATABASE ONLY. Reproduce confirmed metadata differences,
-- not a production dump, complete schema, or production migration.
BEGIN;
DO $guard$ BEGIN IF current_database()<>'crm_transactions_test' OR to_regnamespace('crm_qa_internal') IS NULL
 THEN RAISE EXCEPTION 'CRM_TEST_DATABASE_REQUIRED'; END IF; END $guard$;
ALTER TABLE public.leads DROP COLUMN value;
ALTER TABLE public.scenarios DROP COLUMN organization_id CASCADE;
ALTER TABLE public.proposal_versions DROP COLUMN organization_id CASCADE;
ALTER TABLE public.proposal_signatures DROP COLUMN organization_id CASCADE;
ALTER TABLE public.proposal_signatures ALTER COLUMN proposal_id SET NOT NULL, ALTER COLUMN signature_data SET NOT NULL,
    ALTER COLUMN signature_type SET NOT NULL, ALTER COLUMN signer_name SET NOT NULL, ALTER COLUMN signer_email SET NOT NULL,
    ALTER COLUMN signed_at SET NOT NULL;
ALTER TABLE public.proposals DROP CONSTRAINT IF EXISTS proposals_created_by_fkey;
ALTER TABLE public.proposals ALTER COLUMN created_by TYPE text USING created_by::text;
ALTER TABLE public.deals ALTER COLUMN expected_close_date TYPE timestamptz USING expected_close_date::timestamptz;
ALTER TABLE public.deal_products ALTER COLUMN quantity TYPE integer USING quantity::integer;
ALTER TABLE public.deal_products ADD CONSTRAINT qa_observed_billing CHECK(billing_type IN ('direct','indirect'));
ALTER TABLE public.deal_products ADD CONSTRAINT qa_observed_pricing CHECK(pricing_model IN ('one_time','monthly','annual'));
ALTER TABLE public.accounts ADD CONSTRAINT qa_observed_cnpj UNIQUE(cnpj);
-- Confirmed required fields without defaults in the deployed schema.
ALTER TABLE public.deals ALTER COLUMN company SET NOT NULL;
ALTER TABLE public.account_contacts ALTER COLUMN email SET NOT NULL;
ALTER TABLE public.sales_orders ALTER COLUMN deal_id SET NOT NULL;
COMMIT;
