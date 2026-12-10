CREATE TABLE "sales_order_installments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"due_date" date NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_order_installments_amount_check" CHECK ("sales_order_installments"."amount" > 0),
	CONSTRAINT "sales_order_installments_status_check" CHECK ("sales_order_installments"."status" IN ('pending', 'partial', 'paid'))
);
--> statement-breakpoint
ALTER TABLE "sales_order_installments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "invoice_file_id" uuid;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "invoice_number" text;--> statement-breakpoint
ALTER TABLE "sales_order_installments" ADD CONSTRAINT "sales_order_installments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_installments" ADD CONSTRAINT "sales_order_installments_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_order_installments_order_idx" ON "sales_order_installments" USING btree ("sales_order_id");--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_invoice_file_id_stored_files_id_fk" FOREIGN KEY ("invoice_file_id") REFERENCES "public"."stored_files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_orders_invoice_file_idx" ON "sales_orders" USING btree ("invoice_file_id");--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_invoice_check" CHECK (("sales_orders"."invoice_file_id" IS NULL) = ("sales_orders"."invoice_number" IS NULL));--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_invoice_number_check" CHECK ("sales_orders"."invoice_number" ~ '^[1-9][0-9]{0,8}$');--> statement-breakpoint
CREATE POLICY "sales_order_installments_read" ON "sales_order_installments" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("sales_order_installments"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = "sales_order_installments"."sales_order_id"
        AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "sales_order_installments_invoice_insert" ON "sales_order_installments" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("sales_order_installments"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = "sales_order_installments"."sales_order_id"
        AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid) AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes')) AND "sales_order_installments"."status" = 'pending');
--> statement-breakpoint
GRANT UPDATE (invoice_file_id, invoice_number) ON public.sales_orders TO crm_app;
--> statement-breakpoint
ALTER TABLE public.sales_order_installments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.sales_order_installments FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.sales_order_installments TO crm_app;
--> statement-breakpoint
GRANT INSERT (sales_order_id, amount, due_date) ON public.sales_order_installments TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_order_installments TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.sales_order_installments TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER sales_order_installments_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.sales_order_installments
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
