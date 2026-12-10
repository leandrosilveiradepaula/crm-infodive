CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"owner_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"company" text NOT NULL,
	"contact_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"status" text DEFAULT 'Novo' NOT NULL,
	"interest" text,
	"cnpj" text,
	"ie" text,
	"zip" text,
	"street" text,
	"number" text,
	"complement" text,
	"neighborhood" text,
	"city" text,
	"state" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leads_company_not_blank" CHECK (length(btrim("leads"."company")) BETWEEN 1 AND 200),
	CONSTRAINT "leads_contact_name_not_blank" CHECK (length(btrim("leads"."contact_name")) BETWEEN 1 AND 160),
	CONSTRAINT "leads_email_not_blank" CHECK (length(btrim("leads"."email")) BETWEEN 3 AND 254 AND "leads"."email" = btrim("leads"."email")),
	CONSTRAINT "leads_status_check" CHECK ("leads"."status" IN ('Novo', 'Qualificado', 'Convertido', 'Perdido')),
	CONSTRAINT "leads_state_check" CHECK ("leads"."state" IS NULL OR "leads"."state" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
ALTER TABLE "leads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leads_org_created_idx" ON "leads" USING btree ("organization_id","created_at","id");--> statement-breakpoint
CREATE INDEX "leads_org_owner_status_idx" ON "leads" USING btree ("organization_id","owner_id","status");--> statement-breakpoint
CREATE POLICY "leads_role_scoped_read" ON "leads" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("leads"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
            AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'vendedor'
) AND "leads"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)));--> statement-breakpoint
CREATE POLICY "leads_role_scoped_insert" ON "leads" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("leads"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
            AND EXISTS (
            SELECT 1 FROM public.profiles AS owner
            WHERE owner.id = "leads"."owner_id"
              AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        )
            AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'vendedor'
) AND "leads"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)));--> statement-breakpoint
CREATE POLICY "leads_role_scoped_update" ON "leads" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("leads"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
            AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'vendedor'
) AND "leads"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))) WITH CHECK ("leads"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
            AND EXISTS (
            SELECT 1 FROM public.profiles AS owner
            WHERE owner.id = "leads"."owner_id"
              AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        )
            AND (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
) OR (EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'vendedor'
) AND "leads"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)));--> statement-breakpoint
CREATE POLICY "leads_admin_unlinked_delete" ON "leads" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("leads"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
) AND "leads"."status" <> 'Convertido');
--> statement-breakpoint
ALTER TABLE public.leads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.leads FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE public.leads TO crm_app;
--> statement-breakpoint
-- organization_id e owner_id usam defaults de sessão no fluxo padrão; Admin pode transferir owner_id na mesma Organização.
GRANT INSERT (organization_id, owner_id, company, contact_name, email, phone, status, interest, cnpj, ie, zip, street, number, complement, neighborhood, city, state) ON TABLE public.leads TO crm_app;
--> statement-breakpoint
GRANT UPDATE (owner_id, company, contact_name, email, phone, status, interest, cnpj, ie, zip, street, number, complement, neighborhood, city, state, updated_at) ON TABLE public.leads TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.leads TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE public.leads TO crm_backup;
--> statement-breakpoint
-- AD-17: gatilho invoker reutilizável da Story 3.4 exige contexto de ator válido em toda escrita.
CREATE TRIGGER leads_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.leads
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
