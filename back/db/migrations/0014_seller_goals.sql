CREATE TABLE "seller_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"period" text NOT NULL,
	"period_number" integer NOT NULL,
	"currency" text NOT NULL,
	"target" numeric(14, 2) NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seller_goals_year_check" CHECK ("seller_goals"."year" BETWEEN 1 AND 9999),
	CONSTRAINT "seller_goals_period_check" CHECK (("seller_goals"."period" = 'month' AND "seller_goals"."period_number" BETWEEN 1 AND 12)
        OR ("seller_goals"."period" = 'quarter' AND "seller_goals"."period_number" BETWEEN 1 AND 4)
        OR ("seller_goals"."period" = 'year' AND "seller_goals"."period_number" = 1)),
	CONSTRAINT "seller_goals_currency_check" CHECK ("seller_goals"."currency" IN ('BRL', 'USD')),
	CONSTRAINT "seller_goals_target_check" CHECK ("seller_goals"."target" >= 0),
	CONSTRAINT "seller_goals_revision_check" CHECK ("seller_goals"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "seller_goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "seller_goals" ADD CONSTRAINT "seller_goals_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seller_goals" ADD CONSTRAINT "seller_goals_seller_id_profiles_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "seller_goals_period_unique" ON "seller_goals" USING btree ("organization_id","seller_id","year","period","period_number","currency");--> statement-breakpoint
CREATE POLICY "seller_goals_read" ON "seller_goals" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("seller_goals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "seller_goals"."seller_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)));--> statement-breakpoint
CREATE POLICY "seller_goals_admin_insert" ON "seller_goals" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("seller_goals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin')
            AND EXISTS (SELECT 1 FROM public.profiles AS seller WHERE seller.id = "seller_goals"."seller_id"
                AND seller.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND seller.role = 'vendedor' AND seller.status = 'active'));--> statement-breakpoint
CREATE POLICY "seller_goals_admin_update" ON "seller_goals" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("seller_goals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin')) WITH CHECK ("seller_goals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "seller_goals_admin_delete" ON "seller_goals" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("seller_goals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));
--> statement-breakpoint
ALTER TABLE public.seller_goals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.seller_goals FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE public.seller_goals TO crm_app;
--> statement-breakpoint
-- organization_id vem do default de sessão; Vendedor, período e moeda são a identidade da Meta e não mudam.
GRANT INSERT (seller_id, year, period, period_number, currency, target), UPDATE (target, revision, updated_at)
    ON TABLE public.seller_goals TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.seller_goals TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE public.seller_goals TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER seller_goals_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.seller_goals
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
