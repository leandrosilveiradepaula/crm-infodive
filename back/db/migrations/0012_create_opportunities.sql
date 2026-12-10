CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"owner_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"account_id" uuid,
	"title" text NOT NULL,
	"company" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"stage" text DEFAULT 'qualification' NOT NULL,
	"value" numeric(14, 2) DEFAULT '0' NOT NULL,
	"currency" text DEFAULT 'BRL' NOT NULL,
	"expected_close_date" date,
	"won_at" timestamp with time zone,
	"lost_at" timestamp with time zone,
	"stage_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deals_title_check" CHECK (length(btrim("deals"."title")) BETWEEN 1 AND 200),
	CONSTRAINT "deals_company_check" CHECK (length(btrim("deals"."company")) BETWEEN 1 AND 200),
	CONSTRAINT "deals_value_check" CHECK ("deals"."value" >= 0),
	CONSTRAINT "deals_revision_check" CHECK ("deals"."revision" > 0),
	CONSTRAINT "deals_currency_check" CHECK ("deals"."currency" IN ('BRL', 'USD')),
	CONSTRAINT "deals_stage_check" CHECK ("deals"."stage" IN ('qualification', 'proposal', 'negotiation', 'won', 'lost')),
	CONSTRAINT "deals_close_date_check" CHECK (("deals"."stage" = 'won' AND "deals"."won_at" IS NOT NULL AND "deals"."lost_at" IS NULL)
            OR ("deals"."stage" = 'lost' AND "deals"."lost_at" IS NOT NULL AND "deals"."won_at" IS NULL)
            OR ("deals"."stage" IN ('qualification','proposal','negotiation') AND "deals"."won_at" IS NULL AND "deals"."lost_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "deals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deals_org_owner_stage_idx" ON "deals" USING btree ("organization_id","owner_id","stage");--> statement-breakpoint
CREATE INDEX "deals_org_account_idx" ON "deals" USING btree ("organization_id","account_id");--> statement-breakpoint
CREATE INDEX "deals_org_forecast_idx" ON "deals" USING btree ("organization_id","expected_close_date");--> statement-breakpoint
CREATE INDEX "deals_org_closed_idx" ON "deals" USING btree ("organization_id","won_at","lost_at");--> statement-breakpoint
CREATE POLICY "deals_role_read" ON "deals" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) OR ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'operacoes') AND "deals"."stage" = 'won'));--> statement-breakpoint
CREATE POLICY "deals_commercial_insert" ON "deals" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) AND EXISTS (SELECT 1 FROM public.profiles owner WHERE owner.id = "deals"."owner_id" AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)
        AND ("deals"."account_id" IS NULL OR EXISTS (SELECT 1 FROM public.accounts account WHERE account.id = "deals"."account_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)) AND "deals"."stage" IN ('qualification','proposal','negotiation'));--> statement-breakpoint
CREATE POLICY "deals_commercial_update" ON "deals" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))) WITH CHECK ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) AND EXISTS (SELECT 1 FROM public.profiles owner WHERE owner.id = "deals"."owner_id" AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)
        AND ("deals"."account_id" IS NULL OR EXISTS (SELECT 1 FROM public.accounts account WHERE account.id = "deals"."account_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)));--> statement-breakpoint
CREATE POLICY "deals_admin_delete" ON "deals" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') AND "deals"."stage" IN ('qualification','proposal','negotiation'));

--> statement-breakpoint
ALTER TABLE public.deals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.deals FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE public.deals TO crm_app;
--> statement-breakpoint
GRANT INSERT (title, company, account_id, description, stage, value, currency, expected_close_date) ON TABLE public.deals TO crm_app;
--> statement-breakpoint
GRANT UPDATE (title, company, account_id, description, stage, value, currency, expected_close_date, owner_id, stage_changed_at, revision, updated_at) ON TABLE public.deals TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.deals TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE public.deals TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER deals_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.deals
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
