CREATE TABLE "commission_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" text DEFAULT 'BRL' NOT NULL,
	"paid_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"paid_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commission_payments_currency_check" CHECK ("commission_payments"."currency" = 'BRL')
);
--> statement-breakpoint
ALTER TABLE "commission_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_seller_id_profiles_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_payments" ADD CONSTRAINT "commission_payments_paid_by_profiles_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "commission_payments_sales_order_unique" ON "commission_payments" USING btree ("sales_order_id");--> statement-breakpoint
CREATE INDEX "commission_payments_org_seller_idx" ON "commission_payments" USING btree ("organization_id","seller_id");--> statement-breakpoint
CREATE POLICY "commission_payments_read" ON "commission_payments" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("commission_payments"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes'))
                OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('vendedor')) AND "commission_payments"."seller_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)));--> statement-breakpoint
CREATE POLICY "commission_payments_operations_insert" ON "commission_payments" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("commission_payments"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "commission_payments"."paid_by" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('operacoes'))
                AND EXISTS (SELECT 1 FROM public.sales_orders paid_order
                    JOIN public.deals deal ON deal.id = paid_order.deal_id
                    WHERE paid_order.id = "commission_payments"."sales_order_id" AND paid_order.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
                        AND paid_order.status IN ('cliente_pagou', 'distribuidor_pagou') AND deal.owner_id = "commission_payments"."seller_id"));

--> statement-breakpoint
ALTER TABLE public.commission_payments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.commission_payments FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
-- A frozen amount is history: the app inserts and reads it, never updates or deletes it.
GRANT SELECT ON public.commission_payments TO crm_app;
--> statement-breakpoint
GRANT INSERT (sales_order_id, seller_id, amount) ON public.commission_payments TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commission_payments TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.commission_payments TO crm_backup;
--> statement-breakpoint
CREATE POLICY commission_payments_ops ON public.commission_payments FOR ALL TO crm_ops USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY commission_payments_backup ON public.commission_payments FOR SELECT TO crm_backup USING (true);
--> statement-breakpoint
CREATE TRIGGER commission_payments_require_actor BEFORE INSERT OR UPDATE OR DELETE ON public.commission_payments
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
