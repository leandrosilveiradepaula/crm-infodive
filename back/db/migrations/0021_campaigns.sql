CREATE TABLE "campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"target" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campaigns_name_check" CHECK (length(btrim("campaigns"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "campaigns_description_check" CHECK (length("campaigns"."description") <= 2000),
	CONSTRAINT "campaigns_period_check" CHECK ("campaigns"."end_date" >= "campaigns"."start_date"),
	CONSTRAINT "campaigns_target_check" CHECK ("campaigns"."target" > 0),
	CONSTRAINT "campaigns_currency_check" CHECK ("campaigns"."currency" IN ('BRL', 'USD')),
	CONSTRAINT "campaigns_revision_check" CHECK ("campaigns"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "campaigns_org_period_idx" ON "campaigns" USING btree ("organization_id","start_date");--> statement-breakpoint
CREATE POLICY "campaigns_read" ON "campaigns" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("campaigns"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "campaigns"."active")));--> statement-breakpoint
CREATE POLICY "campaigns_admin_insert" ON "campaigns" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("campaigns"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "campaigns_admin_update" ON "campaigns" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("campaigns"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin')) WITH CHECK ("campaigns"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "campaigns_admin_delete" ON "campaigns" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("campaigns"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));

--> statement-breakpoint
ALTER TABLE public.campaigns FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.campaigns FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE public.campaigns TO crm_app;
--> statement-breakpoint
-- organization_id vem do default de sessão e não muda.
GRANT INSERT (name, description, start_date, end_date, target, currency, active),
    UPDATE (name, description, start_date, end_date, target, currency, active, revision, updated_at)
    ON TABLE public.campaigns TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.campaigns TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE public.campaigns TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER campaigns_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.campaigns
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
