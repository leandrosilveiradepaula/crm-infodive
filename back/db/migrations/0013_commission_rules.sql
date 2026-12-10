CREATE TABLE "commission_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"category" text NOT NULL,
	"account_classification" text NOT NULL,
	"rate_bps" integer NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commission_rules_category_check" CHECK ("commission_rules"."category" IN ('hardware', 'software', 'services')),
	CONSTRAINT "commission_rules_classification_check" CHECK ("commission_rules"."account_classification" IN ('new', 'base')),
	CONSTRAINT "commission_rules_rate_check" CHECK ("commission_rules"."rate_bps" BETWEEN 0 AND 10000),
	CONSTRAINT "commission_rules_revision_check" CHECK ("commission_rules"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "commission_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_seller_id_profiles_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "commission_rules_seller_category_classification_unique" ON "commission_rules" USING btree ("organization_id","seller_id","category","account_classification");--> statement-breakpoint
ALTER TABLE public.commission_rules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.commission_rules FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON public.commission_rules TO crm_app;
--> statement-breakpoint
GRANT INSERT (seller_id, category, account_classification, rate_bps), UPDATE (rate_bps, revision, updated_at)
    ON public.commission_rules TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commission_rules TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.commission_rules TO crm_backup;
--> statement-breakpoint
CREATE POLICY commission_rules_ops ON public.commission_rules FOR ALL TO crm_ops USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY commission_rules_backup ON public.commission_rules FOR SELECT TO crm_backup USING (true);
--> statement-breakpoint
CREATE TRIGGER commission_rules_require_actor BEFORE INSERT OR UPDATE OR DELETE ON public.commission_rules
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE POLICY "commission_rules_admin_read" ON "commission_rules" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("commission_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "commission_rules_admin_insert" ON "commission_rules" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("commission_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin')
            AND EXISTS (SELECT 1 FROM public.profiles AS seller WHERE seller.id = "commission_rules"."seller_id"
                AND seller.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND seller.role = 'vendedor' AND seller.status = 'active'));--> statement-breakpoint
CREATE POLICY "commission_rules_admin_update" ON "commission_rules" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("commission_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin')) WITH CHECK ("commission_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "commission_rules_admin_delete" ON "commission_rules" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("commission_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));
