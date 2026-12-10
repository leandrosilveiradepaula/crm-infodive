CREATE TABLE "contact_suggestion_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_suggestion_blocks_email_check" CHECK ("contact_suggestion_blocks"."email" = lower(btrim("contact_suggestion_blocks"."email")) AND length("contact_suggestion_blocks"."email") BETWEEN 3 AND 320)
);
--> statement-breakpoint
ALTER TABLE "contact_suggestion_blocks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contact_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"owner_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_suggestions_name_check" CHECK (length(btrim("contact_suggestions"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "contact_suggestions_email_check" CHECK ("contact_suggestions"."email" = lower(btrim("contact_suggestions"."email")) AND length("contact_suggestions"."email") BETWEEN 3 AND 320),
	CONSTRAINT "contact_suggestions_status_check" CHECK ("contact_suggestions"."status" IN ('pending', 'approved', 'rejected', 'ignored'))
);
--> statement-breakpoint
ALTER TABLE "contact_suggestions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contact_suggestion_blocks" ADD CONSTRAINT "contact_suggestion_blocks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_suggestions" ADD CONSTRAINT "contact_suggestions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_suggestions" ADD CONSTRAINT "contact_suggestions_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contact_suggestion_blocks_org_email_unique" ON "contact_suggestion_blocks" USING btree ("organization_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_suggestions_owner_email_unique" ON "contact_suggestions" USING btree ("organization_id","owner_id","email");--> statement-breakpoint
CREATE POLICY "contact_suggestion_blocks_read" ON "contact_suggestion_blocks" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("contact_suggestion_blocks"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'
    AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "contact_suggestion_blocks_insert" ON "contact_suggestion_blocks" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("contact_suggestion_blocks"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'
    AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "contact_suggestions_owner_read" ON "contact_suggestions" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("contact_suggestions"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "contact_suggestions"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'
    AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "contact_suggestions_owner_insert" ON "contact_suggestions" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("contact_suggestions"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "contact_suggestions"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'
    AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "contact_suggestions_owner_update" ON "contact_suggestions" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("contact_suggestions"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "contact_suggestions"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'
    AND actor.role IN ('admin', 'vendedor', 'operacoes'))) WITH CHECK ("contact_suggestions"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "contact_suggestions"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active'
    AND actor.role IN ('admin', 'vendedor', 'operacoes')));
--> statement-breakpoint
ALTER TABLE public.contact_suggestions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.contact_suggestion_blocks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.contact_suggestions, public.contact_suggestion_blocks FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON TABLE public.contact_suggestions, public.contact_suggestion_blocks TO crm_app;
--> statement-breakpoint
-- organization_id e owner_id vêm dos defaults de sessão. De uma sugestão só a decisão muda,
-- e nenhuma das duas tabelas aceita exclusão: é o que impede o remetente de voltar.
GRANT INSERT (name, email), UPDATE (status, updated_at) ON TABLE public.contact_suggestions TO crm_app;
--> statement-breakpoint
GRANT INSERT (email) ON TABLE public.contact_suggestion_blocks TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.contact_suggestions, public.contact_suggestion_blocks TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE public.contact_suggestions, public.contact_suggestion_blocks TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER contact_suggestions_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.contact_suggestions
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER contact_suggestion_blocks_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.contact_suggestion_blocks
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
