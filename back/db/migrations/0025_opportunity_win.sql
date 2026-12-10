CREATE TABLE "sales_order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"opportunity_item_id" uuid,
	"product_id" uuid,
	"sku" text,
	"name" text NOT NULL,
	"quantity" integer NOT NULL,
	"pricing_model" text NOT NULL,
	"is_optional" boolean NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"unit_cost" numeric(14, 2) NOT NULL,
	"margin_bps" integer,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_order_items_name_check" CHECK (length(btrim("sales_order_items"."name")) BETWEEN 1 AND 200),
	CONSTRAINT "sales_order_items_quantity_check" CHECK ("sales_order_items"."quantity" BETWEEN 1 AND 100000),
	CONSTRAINT "sales_order_items_recurrence_check" CHECK ("sales_order_items"."pricing_model" IN ('one_time', 'monthly', 'annual')),
	CONSTRAINT "sales_order_items_amount_check" CHECK ("sales_order_items"."unit_price" >= 0 AND "sales_order_items"."unit_cost" >= 0)
);
--> statement-breakpoint
ALTER TABLE "sales_order_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sales_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"deal_id" uuid,
	"distributor_id" uuid,
	"status" text DEFAULT 'pedido_gerado' NOT NULL,
	"billing_entity" text NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"created_by" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_orders_status_check" CHECK ("sales_orders"."status" IN ('pedido_gerado', 'nf_emitida', 'entregue', 'cliente_pagou', 'distribuidor_pagou', 'comissao_paga')),
	CONSTRAINT "sales_orders_billing_entity_check" CHECK ("sales_orders"."billing_entity" IN ('infodive', 'distributor')),
	CONSTRAINT "sales_orders_total_check" CHECK ("sales_orders"."total" >= 0)
);
--> statement-breakpoint
ALTER TABLE "sales_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "billing_type" text;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "closing_evidence_file_id" uuid;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_opportunity_item_id_opportunity_items_id_fk" FOREIGN KEY ("opportunity_item_id") REFERENCES "public"."opportunity_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_distributor_id_accounts_id_fk" FOREIGN KEY ("distributor_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_order_items_order_idx" ON "sales_order_items" USING btree ("sales_order_id");--> statement-breakpoint
CREATE INDEX "sales_order_items_product_idx" ON "sales_order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "sales_order_items_opportunity_item_idx" ON "sales_order_items" USING btree ("opportunity_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_orders_deal_distributor_unique" ON "sales_orders" USING btree ("deal_id","distributor_id") WHERE "sales_orders"."deal_id" IS NOT NULL AND "sales_orders"."distributor_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sales_orders_deal_without_distributor_unique" ON "sales_orders" USING btree ("deal_id") WHERE "sales_orders"."deal_id" IS NOT NULL AND "sales_orders"."distributor_id" IS NULL;--> statement-breakpoint
CREATE INDEX "sales_orders_org_status_idx" ON "sales_orders" USING btree ("organization_id","status");--> statement-breakpoint
CREATE INDEX "sales_orders_distributor_idx" ON "sales_orders" USING btree ("distributor_id");--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_closing_evidence_file_id_stored_files_id_fk" FOREIGN KEY ("closing_evidence_file_id") REFERENCES "public"."stored_files"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_billing_type_check" CHECK ("deals"."billing_type" IN ('direct', 'indirect'));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_closing_check" CHECK (("deals"."billing_type" IS NULL) = ("deals"."closing_evidence_file_id" IS NULL)
            AND ("deals"."closing_evidence_file_id" IS NULL OR "deals"."stage" = 'won'));--> statement-breakpoint
CREATE POLICY "sales_order_items_read" ON "sales_order_items" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("sales_order_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = "sales_order_items"."sales_order_id"
        AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "sales_order_items_closing_insert" ON "sales_order_items" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("sales_order_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.sales_orders parent
        JOIN public.deals deal ON deal.id = parent.deal_id AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        WHERE parent.id = "sales_order_items"."sales_order_id" AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND parent.created_by = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND deal.stage = 'won' AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin')) OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('vendedor')) AND deal.owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid))));--> statement-breakpoint
CREATE POLICY "sales_orders_read" ON "sales_orders" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("sales_orders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes')) OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('vendedor')) AND EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = "sales_orders"."deal_id"
        AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND deal.owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid))));--> statement-breakpoint
CREATE POLICY "sales_orders_closing_insert" ON "sales_orders" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("sales_orders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "sales_orders"."created_by" = NULLIF(current_setting('app.user_id', true), '')::uuid AND "sales_orders"."status" = 'pedido_gerado' AND EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = "sales_orders"."deal_id"
        AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND deal.stage = 'won'
        AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin')) OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('vendedor')) AND deal.owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid))) AND ("sales_orders"."distributor_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = "sales_orders"."distributor_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)));--> statement-breakpoint
ALTER POLICY "deals_commercial_update" ON "deals" TO crm_app USING ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))) WITH CHECK ("deals"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin') OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor') AND "deals"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid)) AND EXISTS (SELECT 1 FROM public.profiles owner WHERE owner.id = "deals"."owner_id" AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)
        AND ("deals"."account_id" IS NULL OR EXISTS (SELECT 1 FROM public.accounts account WHERE account.id = "deals"."account_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)) AND ("deals"."stage" <> 'won' OR "deals"."closing_evidence_file_id" IS NOT NULL));
--> statement-breakpoint
GRANT UPDATE (won_at, billing_type, closing_evidence_file_id) ON TABLE public.deals TO crm_app;
--> statement-breakpoint
ALTER TABLE public.sales_orders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.sales_order_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.sales_orders, public.sales_order_items FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.sales_orders, public.sales_order_items TO crm_app;
--> statement-breakpoint
GRANT INSERT (deal_id, distributor_id, billing_entity, total) ON public.sales_orders TO crm_app;
--> statement-breakpoint
GRANT INSERT (sales_order_id, opportunity_item_id, product_id, sku, name, quantity, pricing_model, is_optional,
    unit_price, unit_cost, margin_bps, position) ON public.sales_order_items TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_orders, public.sales_order_items TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON public.sales_orders, public.sales_order_items TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER sales_orders_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.sales_orders
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER sales_order_items_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.sales_order_items
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
