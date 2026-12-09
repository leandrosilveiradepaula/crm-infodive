-- AD-13 / AD-19: these are infrastructure tables, not business entities. They
-- intentionally have no actor/audit trigger (which would recurse/cache audits).
-- idempotency_keys remains tenant AND actor scoped. rate_limit_counters is the
-- approved global exception: login limits precede authentication and a tenant.
-- Its RLS scope is a transaction-local scope + HMAC; no IP/token is stored.
CREATE TABLE "idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"actor_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"operation" text NOT NULL,
	"key_hash" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_status" integer NOT NULL,
	"response_body" text NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '24 hours' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idempotency_keys_operation_check" CHECK (length("idempotency_keys"."operation") BETWEEN 1 AND 200),
	CONSTRAINT "idempotency_keys_hash_check" CHECK ("idempotency_keys"."key_hash" ~ '^[a-f0-9]{64}$' AND "idempotency_keys"."request_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "idempotency_keys_status_check" CHECK ("idempotency_keys"."response_status" = 200 OR "idempotency_keys"."response_status" BETWEEN 400 AND 499)
);
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "rate_limit_counters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" text NOT NULL,
	"key_hash" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"request_count" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rate_limit_counters_scope_check" CHECK ("rate_limit_counters"."scope" IN ('login', 'proposal_link', 'signature')),
	CONSTRAINT "rate_limit_counters_hash_check" CHECK ("rate_limit_counters"."key_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "rate_limit_counters_count_check" CHECK ("rate_limit_counters"."request_count" > 0)
);
--> statement-breakpoint
ALTER TABLE "rate_limit_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_keys_scope_key_idx" ON "idempotency_keys" USING btree ("organization_id","actor_id","operation","key_hash");--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_idx" ON "idempotency_keys" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idempotency_keys_actor_idx" ON "idempotency_keys" USING btree ("actor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_limit_counters_scope_window_idx" ON "rate_limit_counters" USING btree ("scope","key_hash","window_start");--> statement-breakpoint
CREATE INDEX "rate_limit_counters_expires_idx" ON "rate_limit_counters" USING btree ("expires_at");--> statement-breakpoint
CREATE POLICY "idempotency_keys_actor_read" ON "idempotency_keys" AS PERMISSIVE FOR SELECT TO "crm_app" USING (organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'));--> statement-breakpoint
CREATE POLICY "idempotency_keys_actor_insert" ON "idempotency_keys" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK (organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'));--> statement-breakpoint
CREATE POLICY "idempotency_keys_expired_delete" ON "idempotency_keys" AS PERMISSIVE FOR DELETE TO "crm_app" USING (organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor_id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active') AND expires_at <= statement_timestamp());--> statement-breakpoint
CREATE POLICY "rate_limit_counters_key_read" ON "rate_limit_counters" AS PERMISSIVE FOR SELECT TO "crm_app" USING (scope = NULLIF(current_setting('app.rate_limit_scope', true), '')
    AND key_hash = NULLIF(current_setting('app.rate_limit_key', true), ''));--> statement-breakpoint
CREATE POLICY "rate_limit_counters_key_insert" ON "rate_limit_counters" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK (scope = NULLIF(current_setting('app.rate_limit_scope', true), '')
    AND key_hash = NULLIF(current_setting('app.rate_limit_key', true), ''));--> statement-breakpoint
CREATE POLICY "rate_limit_counters_key_update" ON "rate_limit_counters" AS PERMISSIVE FOR UPDATE TO "crm_app" USING (scope = NULLIF(current_setting('app.rate_limit_scope', true), '')
    AND key_hash = NULLIF(current_setting('app.rate_limit_key', true), '')) WITH CHECK (scope = NULLIF(current_setting('app.rate_limit_scope', true), '')
    AND key_hash = NULLIF(current_setting('app.rate_limit_key', true), ''));--> statement-breakpoint
CREATE POLICY "rate_limit_counters_expired_delete" ON "rate_limit_counters" AS PERMISSIVE FOR DELETE TO "crm_app" USING (scope = NULLIF(current_setting('app.rate_limit_scope', true), '')
    AND key_hash = NULLIF(current_setting('app.rate_limit_key', true), '') AND expires_at <= statement_timestamp());
--> statement-breakpoint
ALTER TABLE public.idempotency_keys FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.rate_limit_counters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.idempotency_keys, public.rate_limit_counters FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.idempotency_keys, public.rate_limit_counters TO crm_app, crm_ops, crm_backup;
--> statement-breakpoint
GRANT INSERT (operation, key_hash, request_hash, response_status, response_body) ON public.idempotency_keys TO crm_app;
--> statement-breakpoint
GRANT INSERT (scope, key_hash, window_start, request_count, expires_at) ON public.rate_limit_counters TO crm_app;
--> statement-breakpoint
GRANT UPDATE (request_count, updated_at) ON public.rate_limit_counters TO crm_app;
--> statement-breakpoint
-- Runtime DELETE is restricted by expiry AND scope in RLS. Human crm_ops has
-- BYPASSRLS for global expiry maintenance (AD-5); it cannot UPDATE responses or
-- counter values, and neither runtime nor ops may TRUNCATE either table.
GRANT DELETE ON public.idempotency_keys, public.rate_limit_counters TO crm_app, crm_ops;
