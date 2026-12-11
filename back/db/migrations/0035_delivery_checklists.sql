CREATE TABLE "delivery_checklists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"responsible_id" uuid NOT NULL,
	"checklist" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"completed_at" timestamp with time zone,
	"acceptance_term_file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_checklists_revision_check" CHECK ("delivery_checklists"."revision" > 0),
	CONSTRAINT "delivery_checklists_status_check" CHECK ("delivery_checklists"."status" IN ('pending', 'in_progress', 'completed')
            AND ("delivery_checklists"."status" = 'completed') = ("delivery_checklists"."completed_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "delivery_checklists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "delivery_checklists" ADD CONSTRAINT "delivery_checklists_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_checklists" ADD CONSTRAINT "delivery_checklists_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_checklists" ADD CONSTRAINT "delivery_checklists_responsible_id_profiles_id_fk" FOREIGN KEY ("responsible_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_checklists" ADD CONSTRAINT "delivery_checklists_acceptance_term_file_id_stored_files_id_fk" FOREIGN KEY ("acceptance_term_file_id") REFERENCES "public"."stored_files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_checklists_order_unique" ON "delivery_checklists" USING btree ("sales_order_id");--> statement-breakpoint
CREATE INDEX "delivery_checklists_responsible_idx" ON "delivery_checklists" USING btree ("responsible_id");--> statement-breakpoint
CREATE INDEX "delivery_checklists_term_idx" ON "delivery_checklists" USING btree ("acceptance_term_file_id");--> statement-breakpoint
CREATE POLICY "delivery_checklists_read" ON "delivery_checklists" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("delivery_checklists"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.sales_orders parent WHERE parent.id = "delivery_checklists"."sales_order_id" AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "delivery_checklists_insert" ON "delivery_checklists" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("delivery_checklists"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.sales_orders parent WHERE parent.id = "delivery_checklists"."sales_order_id" AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid) AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes')) AND EXISTS (SELECT 1 FROM public.profiles assignee WHERE assignee.id = "delivery_checklists"."responsible_id"
        AND assignee.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND assignee.status = 'active') AND "delivery_checklists"."status" = 'pending');--> statement-breakpoint
CREATE POLICY "delivery_checklists_update" ON "delivery_checklists" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("delivery_checklists"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.sales_orders parent WHERE parent.id = "delivery_checklists"."sales_order_id" AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid) AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes'))) WITH CHECK ("delivery_checklists"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.sales_orders parent WHERE parent.id = "delivery_checklists"."sales_order_id" AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid) AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes')) AND EXISTS (SELECT 1 FROM public.profiles assignee WHERE assignee.id = "delivery_checklists"."responsible_id"
        AND assignee.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND assignee.status = 'active') AND ("delivery_checklists"."acceptance_term_file_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.stored_files term WHERE term.id = "delivery_checklists"."acceptance_term_file_id"
        AND term.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND term.entity_type = 'sales_order'
        AND term.entity_id = "delivery_checklists"."sales_order_id" AND term.category = 'acceptance_term'
        AND term.content_type = 'application/pdf' AND term.status = 'active')));
--> statement-breakpoint
ALTER TABLE public.delivery_checklists FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.delivery_checklists FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.delivery_checklists TO crm_app;
--> statement-breakpoint
GRANT INSERT (sales_order_id, responsible_id, checklist) ON public.delivery_checklists TO crm_app;
--> statement-breakpoint
GRANT UPDATE (responsible_id, checklist, status, revision, completed_at, acceptance_term_file_id, updated_at) ON public.delivery_checklists TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_checklists TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.delivery_checklists TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER delivery_checklists_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.delivery_checklists
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
