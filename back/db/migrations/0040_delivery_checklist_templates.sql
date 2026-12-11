CREATE TABLE "delivery_checklist_templates" (
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"sale_type" text NOT NULL,
	"labels" text[] NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "delivery_checklist_templates_organization_id_sale_type_pk" PRIMARY KEY("organization_id","sale_type"),
	CONSTRAINT "delivery_checklist_templates_type_check" CHECK ("delivery_checklist_templates"."sale_type" IN ('hardware', 'software', 'services')),
	CONSTRAINT "delivery_checklist_templates_labels_check" CHECK (cardinality("delivery_checklist_templates"."labels") BETWEEN 1 AND 30),
	CONSTRAINT "delivery_checklist_templates_revision_check" CHECK ("delivery_checklist_templates"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "delivery_checklist_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "delivery_checklists" ADD COLUMN "steps" jsonb;--> statement-breakpoint
ALTER TABLE "delivery_checklist_templates" ADD CONSTRAINT "delivery_checklist_templates_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "delivery_checklist_templates_read" ON "delivery_checklist_templates" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("delivery_checklist_templates"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes')));--> statement-breakpoint
CREATE POLICY "delivery_checklist_templates_insert" ON "delivery_checklist_templates" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("delivery_checklist_templates"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));--> statement-breakpoint
CREATE POLICY "delivery_checklist_templates_update" ON "delivery_checklist_templates" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("delivery_checklist_templates"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin')) WITH CHECK ("delivery_checklist_templates"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'));
--> statement-breakpoint
ALTER TABLE public.delivery_checklist_templates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.delivery_checklist_templates FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.delivery_checklist_templates TO crm_app, crm_backup;
--> statement-breakpoint
GRANT INSERT (sale_type, labels) ON public.delivery_checklist_templates TO crm_app;
--> statement-breakpoint
GRANT UPDATE (labels, revision) ON public.delivery_checklist_templates TO crm_app;
--> statement-breakpoint
GRANT INSERT (steps) ON public.delivery_checklists TO crm_app;
--> statement-breakpoint
CREATE TRIGGER delivery_checklist_templates_actor_context
    BEFORE INSERT OR UPDATE OR DELETE ON public.delivery_checklist_templates
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
