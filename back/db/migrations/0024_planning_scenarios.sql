CREATE TABLE "planning_scenarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"owner_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"name" text NOT NULL,
	"premises" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planning_scenarios_name_check" CHECK (length(btrim("planning_scenarios"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "planning_scenarios_premises_check" CHECK (jsonb_typeof("planning_scenarios"."premises") = 'object')
);
--> statement-breakpoint
ALTER TABLE "planning_scenarios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "planning_scenarios" ADD CONSTRAINT "planning_scenarios_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planning_scenarios" ADD CONSTRAINT "planning_scenarios_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "planning_scenarios_org_owner_idx" ON "planning_scenarios" USING btree ("organization_id","owner_id");--> statement-breakpoint
CREATE POLICY "planning_scenarios_owner_read" ON "planning_scenarios" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("planning_scenarios"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "planning_scenarios"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "planning_scenarios_owner_insert" ON "planning_scenarios" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("planning_scenarios"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "planning_scenarios"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "planning_scenarios_owner_delete" ON "planning_scenarios" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("planning_scenarios"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "planning_scenarios"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));

--> statement-breakpoint
ALTER TABLE public.planning_scenarios FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.planning_scenarios FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE public.planning_scenarios TO crm_app;
--> statement-breakpoint
-- organization_id e owner_id vêm dos defaults de sessão. Um Cenário salvo não é editado.
GRANT INSERT (name, premises) ON TABLE public.planning_scenarios TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.planning_scenarios TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE public.planning_scenarios TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER planning_scenarios_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.planning_scenarios
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
