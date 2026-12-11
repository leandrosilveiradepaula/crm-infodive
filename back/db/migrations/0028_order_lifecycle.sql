DROP INDEX "sales_orders_deal_distributor_unique";--> statement-breakpoint
DROP INDEX "sales_orders_deal_without_distributor_unique";--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "is_manual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "billed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "sales_orders_deal_distributor_unique" ON "sales_orders" USING btree ("deal_id","distributor_id") WHERE "sales_orders"."deal_id" IS NOT NULL AND "sales_orders"."distributor_id" IS NOT NULL AND NOT "sales_orders"."is_manual";--> statement-breakpoint
CREATE UNIQUE INDEX "sales_orders_deal_without_distributor_unique" ON "sales_orders" USING btree ("deal_id") WHERE "sales_orders"."deal_id" IS NOT NULL AND "sales_orders"."distributor_id" IS NULL AND NOT "sales_orders"."is_manual";--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_revision_check" CHECK ("sales_orders"."revision" > 0);--> statement-breakpoint
CREATE POLICY "sales_order_items_manual_insert" ON "sales_order_items" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("sales_order_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = "sales_order_items"."sales_order_id"
        AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND parent.is_manual AND parent.status = 'pedido_gerado') AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin')));--> statement-breakpoint
CREATE POLICY "sales_order_items_draft_delete" ON "sales_order_items" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("sales_order_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.sales_orders parent WHERE parent.id = "sales_order_items"."sales_order_id"
        AND parent.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND parent.is_manual AND parent.status = 'pedido_gerado') AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin')));--> statement-breakpoint
CREATE POLICY "sales_orders_manual_insert" ON "sales_orders" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("sales_orders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "sales_orders"."created_by" = NULLIF(current_setting('app.user_id', true), '')::uuid AND "sales_orders"."status" = 'pedido_gerado' AND "sales_orders"."is_manual"
                AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin')) AND ("sales_orders"."deal_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.deals deal WHERE deal.id = "sales_orders"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)) AND ("sales_orders"."distributor_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = "sales_orders"."distributor_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)));--> statement-breakpoint
CREATE POLICY "sales_orders_lifecycle_update" ON "sales_orders" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("sales_orders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes'))) WITH CHECK ("sales_orders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin', 'operacoes')));--> statement-breakpoint
CREATE POLICY "sales_orders_draft_delete" ON "sales_orders" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("sales_orders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin')) AND "sales_orders"."is_manual" AND "sales_orders"."status" = 'pedido_gerado');--> statement-breakpoint
ALTER POLICY "sales_orders_closing_insert" ON "sales_orders" TO crm_app WITH CHECK ("sales_orders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "sales_orders"."created_by" = NULLIF(current_setting('app.user_id', true), '')::uuid AND "sales_orders"."status" = 'pedido_gerado' AND NOT "sales_orders"."is_manual"
                AND EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = "sales_orders"."deal_id"
        AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND deal.stage = 'won'
        AND (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('admin')) OR (EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
    AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role IN ('vendedor')) AND deal.owner_id = NULLIF(current_setting('app.user_id', true), '')::uuid))) AND ("sales_orders"."distributor_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = "sales_orders"."distributor_id" AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)));
--> statement-breakpoint
GRANT INSERT (is_manual) ON public.sales_orders TO crm_app;
--> statement-breakpoint
GRANT UPDATE (status, revision, billed_at, delivered_at, updated_at) ON public.sales_orders TO crm_app;
--> statement-breakpoint
GRANT DELETE ON public.sales_orders, public.sales_order_items TO crm_app;
