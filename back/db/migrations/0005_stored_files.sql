CREATE TABLE "stored_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"uploaded_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"category" text DEFAULT 'outro' NOT NULL,
	"file_name" text NOT NULL,
	"object_key" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stored_files_entity_type_check" CHECK ("stored_files"."entity_type" IN ('account', 'deal', 'proposal', 'sales_order', 'organization')),
	CONSTRAINT "stored_files_category_check" CHECK (length("stored_files"."category") BETWEEN 1 AND 60 AND "stored_files"."category" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "stored_files_file_name_check" CHECK (length(btrim("stored_files"."file_name")) BETWEEN 1 AND 255),
	CONSTRAINT "stored_files_object_key_check" CHECK ("stored_files"."object_key" LIKE ("stored_files"."organization_id"::text || '/%') AND position('..' in "stored_files"."object_key") = 0 AND position(E'\\' in "stored_files"."object_key") = 0),
	CONSTRAINT "stored_files_content_type_check" CHECK (length(btrim("stored_files"."content_type")) > 0),
	CONSTRAINT "stored_files_size_bytes_check" CHECK ("stored_files"."size_bytes" BETWEEN 1 AND 26214400),
	CONSTRAINT "stored_files_status_check" CHECK ("stored_files"."status" IN ('pending', 'active', 'deleted')),
	CONSTRAINT "stored_files_deleted_consistency_check" CHECK (("stored_files"."status" = 'deleted' AND "stored_files"."deleted_at" IS NOT NULL AND "stored_files"."deleted_by" IS NOT NULL) OR ("stored_files"."status" <> 'deleted' AND "stored_files"."deleted_at" IS NULL AND "stored_files"."deleted_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "stored_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_uploaded_by_profiles_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_deleted_by_profiles_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stored_files_object_key_unique" ON "stored_files" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX "stored_files_org_entity_idx" ON "stored_files" USING btree ("organization_id","entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "stored_files_org_status_idx" ON "stored_files" USING btree ("organization_id","status");--> statement-breakpoint
CREATE POLICY "stored_files_tenant_read" ON "stored_files" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "stored_files_actor_insert" ON "stored_files" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND "stored_files"."uploaded_by" = NULLIF(current_setting('app.user_id', true), '')::uuid
                AND "stored_files"."status" = 'pending'
                AND "stored_files"."deleted_at" IS NULL
                AND "stored_files"."deleted_by" IS NULL
                AND EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active'
                ));--> statement-breakpoint
CREATE POLICY "stored_files_actor_update" ON "stored_files" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active'
                )) WITH CHECK ("stored_files"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid
                AND ("stored_files"."deleted_by" IS NULL OR "stored_files"."deleted_by" = NULLIF(current_setting('app.user_id', true), '')::uuid)
                AND EXISTS (
                    SELECT 1 FROM public.profiles AS actor
                    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                      AND actor.status = 'active'
                ));
--> statement-breakpoint
ALTER TABLE public.stored_files FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.stored_files FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON TABLE public.stored_files TO crm_app, crm_ops, crm_backup;
--> statement-breakpoint
-- organization_id e uploaded_by vêm sempre dos DEFAULTs de sessão; exclusão pelo app é apenas lógica (AD-11).
GRANT INSERT (id, entity_type, entity_id, category, file_name, object_key, content_type, size_bytes, status) ON TABLE public.stored_files TO crm_app;
--> statement-breakpoint
GRANT UPDATE (status, deleted_at, deleted_by, updated_at) ON TABLE public.stored_files TO crm_app;
--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON TABLE public.stored_files TO crm_ops;
--> statement-breakpoint
-- AD-17: gatilho invoker reutilizável da Story 3.4 exige contexto de ator válido em toda escrita.
CREATE TRIGGER stored_files_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.stored_files
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
