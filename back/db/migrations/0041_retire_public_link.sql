DROP POLICY "audit_events_public_link_signature_insert" ON "audit_events" CASCADE;--> statement-breakpoint
DROP POLICY "audit_events_public_link_insert" ON "audit_events" CASCADE;--> statement-breakpoint
DROP POLICY "deals_public_read" ON "deals" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_links_public_read" ON "proposal_links" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_signatures_public_insert" ON "proposal_signatures" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_signatures_public_read" ON "proposal_signatures" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_versions_public_read" ON "proposal_versions" CASCADE;--> statement-breakpoint
DROP POLICY "proposals_public_viewed" ON "proposals" CASCADE;--> statement-breakpoint
DROP POLICY "proposals_public_read" ON "proposals" CASCADE;--> statement-breakpoint
DROP POLICY "proposals_public_signed" ON "proposals" CASCADE;--> statement-breakpoint
DROP POLICY "rate_limit_counters_public_link_insert" ON "rate_limit_counters" CASCADE;--> statement-breakpoint
DROP POLICY "rate_limit_counters_public_link_update" ON "rate_limit_counters" CASCADE;--> statement-breakpoint
DROP POLICY "rate_limit_counters_public_link_read" ON "rate_limit_counters" CASCADE;--> statement-breakpoint
DROP POLICY "stored_files_public_logo_read" ON "stored_files" CASCADE;
DROP POLICY "audit_events_public_link_signature_insert" ON "audit_events" CASCADE;--> statement-breakpoint
DROP POLICY "audit_events_public_link_insert" ON "audit_events" CASCADE;--> statement-breakpoint
DROP POLICY "deals_public_read" ON "deals" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_links_public_read" ON "proposal_links" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_signatures_public_insert" ON "proposal_signatures" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_signatures_public_read" ON "proposal_signatures" CASCADE;--> statement-breakpoint
DROP POLICY "proposal_versions_public_read" ON "proposal_versions" CASCADE;--> statement-breakpoint
DROP POLICY "proposals_public_viewed" ON "proposals" CASCADE;--> statement-breakpoint
DROP POLICY "proposals_public_read" ON "proposals" CASCADE;--> statement-breakpoint
DROP POLICY "proposals_public_signed" ON "proposals" CASCADE;--> statement-breakpoint
DROP POLICY "rate_limit_counters_public_link_insert" ON "rate_limit_counters" CASCADE;--> statement-breakpoint
DROP POLICY "rate_limit_counters_public_link_update" ON "rate_limit_counters" CASCADE;--> statement-breakpoint
DROP POLICY "rate_limit_counters_public_link_read" ON "rate_limit_counters" CASCADE;--> statement-breakpoint
DROP POLICY "stored_files_public_logo_read" ON "stored_files" CASCADE;
-- 13.1 (Link público retirado): as duas funções de crm_public saem. Tabelas, linhas e assinaturas ficam como histórico.
DROP FUNCTION IF EXISTS public.read_proposal_link(text);--> statement-breakpoint
DROP FUNCTION IF EXISTS public.sign_proposal_link(text, jsonb, bytea);--> statement-breakpoint
-- O papel crm_public continua existindo, sem login, porque as migrations 0032 e 0033 o citam (ver bootstrap-roles.sql).
REVOKE USAGE ON SCHEMA public FROM crm_public;
