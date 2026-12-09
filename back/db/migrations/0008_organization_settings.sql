ALTER TABLE "organizations" ADD COLUMN "support_email" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "cnpj" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "ie" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "street" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "number" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "complement" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "neighborhood" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "city" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "state" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "zip" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "primary_color" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "secondary_color" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "logo_file_id" uuid;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_logo_file_id_stored_files_id_fk" FOREIGN KEY ("logo_file_id") REFERENCES "public"."stored_files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_name_not_blank" CHECK (length(btrim("organizations"."name")) BETWEEN 1 AND 200);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_revision_check" CHECK ("organizations"."revision" >= 0);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_primary_color_check" CHECK ("organizations"."primary_color" IS NULL OR "organizations"."primary_color" ~ '^#[0-9a-fA-F]{6}$');--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_secondary_color_check" CHECK ("organizations"."secondary_color" IS NULL OR "organizations"."secondary_color" ~ '^#[0-9a-fA-F]{6}$');--> statement-breakpoint
DROP POLICY "organizations_tenant_isolation" ON "organizations" CASCADE;--> statement-breakpoint
CREATE POLICY "organizations_admin_update" ON "organizations" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("organizations"."id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin')) WITH CHECK ("organizations"."id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "organizations_tenant_isolation" ON "organizations" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("organizations"."id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
-- Only the editable identity can be updated. Organization creation remains an operator operation.
REVOKE INSERT, UPDATE ON public.organizations FROM crm_app;
--> statement-breakpoint
GRANT UPDATE (name, support_email, cnpj, ie, street, number, complement, neighborhood,
    city, state, zip, primary_color, secondary_color, logo_file_id, revision, updated_at)
    ON public.organizations TO crm_app;
