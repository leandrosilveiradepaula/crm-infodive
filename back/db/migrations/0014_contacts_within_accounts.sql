CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"mobile_phone" text DEFAULT '' NOT NULL,
	"landline_phone" text DEFAULT '' NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"linkedin" text DEFAULT '' NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_name_not_blank" CHECK (length(btrim("contacts"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "contacts_revision_nonnegative" CHECK ("contacts"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contacts_org_account_name_idx" ON "contacts" USING btree ("organization_id","account_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "contacts_primary_per_account_unique" ON "contacts" USING btree ("organization_id","account_id") WHERE "contacts"."is_primary" = true;--> statement-breakpoint
CREATE POLICY "contacts_tenant_read" ON "contacts" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor', 'operacoes')));--> statement-breakpoint
CREATE POLICY "contacts_commercial_insert" ON "contacts" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor'))
            AND EXISTS (SELECT 1 FROM public.accounts parent WHERE parent.id = "contacts"."account_id" AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "contacts_commercial_update" ON "contacts" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor'))) WITH CHECK ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role IN ('admin', 'vendedor')));--> statement-breakpoint
CREATE POLICY "contacts_admin_delete" ON "contacts" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("contacts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role IN ('admin')));
--> statement-breakpoint
ALTER TABLE public.contacts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.contacts FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON TABLE public.contacts TO crm_app, crm_ops, crm_backup;
--> statement-breakpoint
GRANT INSERT (account_id, name, email, mobile_phone, landline_phone, role, linkedin, is_primary) ON public.contacts TO crm_app;
--> statement-breakpoint
GRANT UPDATE (name, email, mobile_phone, landline_phone, role, linkedin, is_primary, revision, updated_at) ON public.contacts TO crm_app;
--> statement-breakpoint
GRANT DELETE ON public.contacts TO crm_app;
--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON public.contacts TO crm_ops;
--> statement-breakpoint
CREATE TRIGGER contacts_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.contacts
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
