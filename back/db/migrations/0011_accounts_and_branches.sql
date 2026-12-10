CREATE TABLE "account_branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"cnpj" text,
	"ie" text DEFAULT '' NOT NULL,
	"phone" text,
	"zip" text,
	"street" text DEFAULT '' NOT NULL,
	"number" text DEFAULT '' NOT NULL,
	"complement" text DEFAULT '' NOT NULL,
	"neighborhood" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"state" text DEFAULT '' NOT NULL,
	"payment_terms" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_branches_name_not_blank" CHECK (length(btrim("account_branches"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "account_branches_cnpj_format_check" CHECK ("account_branches"."cnpj" IS NULL OR "account_branches"."cnpj" ~ '^[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}$'),
	CONSTRAINT "account_branches_phone_format_check" CHECK ("account_branches"."phone" IS NULL OR "account_branches"."phone" ~ '^\([0-9]{2}\) [0-9]{4,5}-[0-9]{4}$'),
	CONSTRAINT "account_branches_zip_format_check" CHECK ("account_branches"."zip" IS NULL OR "account_branches"."zip" ~ '^[0-9]{5}-[0-9]{3}$'),
	CONSTRAINT "account_branches_state_check" CHECK ("account_branches"."state" = '' OR "account_branches"."state" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
ALTER TABLE "account_branches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "account_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"stored_file_id" uuid NOT NULL,
	"category" text DEFAULT 'outro' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"uploaded_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_documents_category_check" CHECK ("account_documents"."category" IN ('contrato_social', 'financeiro', 'fiscal', 'certificado', 'contrato', 'nf', 'outro')),
	CONSTRAINT "account_documents_description_check" CHECK (length("account_documents"."description") <= 500),
	CONSTRAINT "account_documents_deleted_pair_check" CHECK (("account_documents"."deleted_at" IS NULL AND "account_documents"."deleted_by" IS NULL) OR ("account_documents"."deleted_at" IS NOT NULL AND "account_documents"."deleted_by" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "account_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"name" text NOT NULL,
	"cnpj" text,
	"ie" text DEFAULT '' NOT NULL,
	"segment" text DEFAULT 'Geral' NOT NULL,
	"relationship_type" text DEFAULT 'Cliente' NOT NULL,
	"status" text DEFAULT 'Ativo' NOT NULL,
	"phone" text,
	"zip" text,
	"street" text DEFAULT '' NOT NULL,
	"number" text DEFAULT '' NOT NULL,
	"complement" text DEFAULT '' NOT NULL,
	"neighborhood" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"state" text DEFAULT '' NOT NULL,
	"payment_terms" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_name_not_blank" CHECK (length(btrim("accounts"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "accounts_cnpj_format_check" CHECK ("accounts"."cnpj" IS NULL OR "accounts"."cnpj" ~ '^[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}$'),
	CONSTRAINT "accounts_phone_format_check" CHECK ("accounts"."phone" IS NULL OR "accounts"."phone" ~ '^\([0-9]{2}\) [0-9]{4,5}-[0-9]{4}$'),
	CONSTRAINT "accounts_zip_format_check" CHECK ("accounts"."zip" IS NULL OR "accounts"."zip" ~ '^[0-9]{5}-[0-9]{3}$'),
	CONSTRAINT "accounts_state_check" CHECK ("accounts"."state" = '' OR "accounts"."state" ~ '^[A-Z]{2}$'),
	CONSTRAINT "accounts_status_check" CHECK ("accounts"."status" IN ('Ativo', 'Inativo')),
	CONSTRAINT "accounts_relationship_type_check" CHECK ("accounts"."relationship_type" IN ('Cliente', 'Parceiro', 'Fornecedor', 'Distribuidor', 'Fabricante', 'Outro')),
	CONSTRAINT "accounts_revision_check" CHECK ("accounts"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account_branches" ADD CONSTRAINT "account_branches_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_branches" ADD CONSTRAINT "account_branches_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_documents" ADD CONSTRAINT "account_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_documents" ADD CONSTRAINT "account_documents_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_documents" ADD CONSTRAINT "account_documents_stored_file_id_stored_files_id_fk" FOREIGN KEY ("stored_file_id") REFERENCES "public"."stored_files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_documents" ADD CONSTRAINT "account_documents_uploaded_by_profiles_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_documents" ADD CONSTRAINT "account_documents_deleted_by_profiles_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_branches_org_account_idx" ON "account_branches" USING btree ("organization_id","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "account_branches_org_cnpj_unique" ON "account_branches" USING btree ("organization_id","cnpj") WHERE "account_branches"."cnpj" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "account_documents_stored_file_unique" ON "account_documents" USING btree ("stored_file_id");--> statement-breakpoint
CREATE INDEX "account_documents_org_account_idx" ON "account_documents" USING btree ("organization_id","account_id","deleted_at");--> statement-breakpoint
CREATE INDEX "accounts_org_name_idx" ON "accounts" USING btree ("organization_id","name");--> statement-breakpoint
CREATE INDEX "accounts_org_relationship_idx" ON "accounts" USING btree ("organization_id","relationship_type");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_org_cnpj_unique" ON "accounts" USING btree ("organization_id","cnpj") WHERE "accounts"."cnpj" IS NOT NULL;--> statement-breakpoint
CREATE POLICY "account_branches_tenant_read" ON "account_branches" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "account_branches_commercial_insert" ON "account_branches" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND EXISTS (
                    SELECT 1 FROM public.accounts AS parent
                    WHERE parent.id = "account_branches"."account_id"
                      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                )
                AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor')
));--> statement-breakpoint
CREATE POLICY "account_branches_actor_update" ON "account_branches" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor', 'operacoes')
)) WITH CHECK ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND EXISTS (
                    SELECT 1 FROM public.accounts AS parent
                    WHERE parent.id = "account_branches"."account_id"
                      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                )
                AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor', 'operacoes')
));--> statement-breakpoint
CREATE POLICY "account_branches_commercial_delete" ON "account_branches" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("account_branches"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor')
));--> statement-breakpoint
CREATE POLICY "account_documents_tenant_read" ON "account_documents" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "account_documents_commercial_insert" ON "account_documents" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND "account_documents"."uploaded_by" = NULLIF(current_setting('app.user_id', true), '')::uuid
                AND "account_documents"."deleted_at" IS NULL
                AND "account_documents"."deleted_by" IS NULL
                AND EXISTS (
                    SELECT 1 FROM public.accounts AS parent
                    WHERE parent.id = "account_documents"."account_id"
                      AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                )
                AND EXISTS (
                    SELECT 1 FROM public.stored_files AS sf
                    WHERE sf.id = "account_documents"."stored_file_id"
                      AND sf.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                )
                AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor')
));--> statement-breakpoint
CREATE POLICY "account_documents_admin_update" ON "account_documents" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
)) WITH CHECK ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND ("account_documents"."deleted_by" IS NULL OR "account_documents"."deleted_by" = NULLIF(current_setting('app.user_id', true), '')::uuid)
                AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
));--> statement-breakpoint
CREATE POLICY "account_documents_admin_delete" ON "account_documents" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("account_documents"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
));--> statement-breakpoint
CREATE POLICY "accounts_tenant_read" ON "accounts" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "accounts_commercial_insert" ON "accounts" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor')
));--> statement-breakpoint
CREATE POLICY "accounts_actor_update" ON "accounts" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor', 'operacoes')
)) WITH CHECK ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin', 'vendedor', 'operacoes')
));--> statement-breakpoint
CREATE POLICY "accounts_admin_delete" ON "accounts" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("accounts"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active'
      AND actor.role IN ('admin')
));
--> statement-breakpoint
ALTER TABLE public.accounts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.account_branches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.account_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.accounts FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
REVOKE ALL ON TABLE public.account_branches FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
REVOKE ALL ON TABLE public.account_documents FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON TABLE public.accounts, public.account_branches, public.account_documents TO crm_app, crm_ops, crm_backup;
--> statement-breakpoint
-- organization_id vem sempre do DEFAULT de sessão; escrita/exclusão passam por RLS e pelo service.
GRANT INSERT (id, name, cnpj, ie, segment, relationship_type, status, phone, zip, street, number, complement, neighborhood, city, state, payment_terms, tags, description, revision) ON TABLE public.accounts TO crm_app;
--> statement-breakpoint
GRANT UPDATE (name, cnpj, ie, segment, relationship_type, status, phone, zip, street, number, complement, neighborhood, city, state, payment_terms, tags, description, revision, updated_at) ON TABLE public.accounts TO crm_app;
--> statement-breakpoint
GRANT DELETE ON TABLE public.accounts TO crm_app;
--> statement-breakpoint
GRANT INSERT (id, account_id, name, cnpj, ie, phone, zip, street, number, complement, neighborhood, city, state, payment_terms) ON TABLE public.account_branches TO crm_app;
--> statement-breakpoint
GRANT UPDATE (name, cnpj, ie, phone, zip, street, number, complement, neighborhood, city, state, payment_terms, updated_at) ON TABLE public.account_branches TO crm_app;
--> statement-breakpoint
GRANT DELETE ON TABLE public.account_branches TO crm_app;
--> statement-breakpoint
-- organization_id e uploaded_by vêm sempre dos DEFAULTs de sessão.
GRANT INSERT (id, account_id, stored_file_id, category, description) ON TABLE public.account_documents TO crm_app;
--> statement-breakpoint
GRANT UPDATE (deleted_at, deleted_by, updated_at) ON TABLE public.account_documents TO crm_app;
--> statement-breakpoint
GRANT DELETE ON TABLE public.account_documents TO crm_app;
--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON TABLE public.accounts, public.account_branches, public.account_documents TO crm_ops;
--> statement-breakpoint
-- AD-17: gatilho invoker reutilizável da Story 3.4 exige contexto de ator válido em toda escrita.
CREATE TRIGGER accounts_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.accounts
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER account_branches_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.account_branches
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER account_documents_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.account_documents
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
-- FR-3: a restrição de faturamento também vale para DML direto de crm_app.
CREATE FUNCTION public.require_account_billing_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
    actor_role text;
    billing_columns text[] := ARRAY[
        'cnpj', 'ie', 'zip', 'street', 'number', 'complement',
        'neighborhood', 'city', 'state', 'payment_terms', 'updated_at'
    ];
BEGIN
    IF current_user <> 'crm_app' THEN RETURN NEW; END IF;
    SELECT role INTO actor_role FROM public.profiles
    WHERE id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND status = 'active';
    IF actor_role = 'operacoes' THEN
        IF TG_TABLE_NAME = 'accounts' THEN
            billing_columns := billing_columns || ARRAY['revision'];
        END IF;
        IF (to_jsonb(NEW) - billing_columns) IS DISTINCT FROM (to_jsonb(OLD) - billing_columns) THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'CRM_FORBIDDEN';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.require_account_billing_scope() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER accounts_billing_scope BEFORE UPDATE ON public.accounts
    FOR EACH ROW EXECUTE FUNCTION public.require_account_billing_scope();
--> statement-breakpoint
CREATE TRIGGER account_branches_billing_scope BEFORE UPDATE ON public.account_branches
    FOR EACH ROW EXECUTE FUNCTION public.require_account_billing_scope();
