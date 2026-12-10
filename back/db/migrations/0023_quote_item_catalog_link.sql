ALTER TABLE "opportunity_items" ADD COLUMN "product_id" uuid;--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD COLUMN "sku" text;--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD COLUMN "position" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "opportunity_items_position_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD CONSTRAINT "opportunity_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "opportunity_items_product_idx" ON "opportunity_items" USING btree ("product_id");--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD CONSTRAINT "opportunity_items_sku_check" CHECK (length(btrim("opportunity_items"."sku")) BETWEEN 1 AND 300);--> statement-breakpoint
ALTER POLICY "opportunity_items_insert" ON "opportunity_items" TO crm_app WITH CHECK ("opportunity_items"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.deals deal
        JOIN public.profiles profile ON profile.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND profile.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
        WHERE deal.id = "opportunity_items"."deal_id" AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND deal.stage IN ('qualification','proposal','negotiation')
          AND profile.status = 'active' AND (profile.role = 'admin' OR (profile.role = 'vendedor' AND deal.owner_id = profile.id))) AND ("opportunity_items"."distributor_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts account WHERE account.id = "opportunity_items"."distributor_id"
        AND account.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND account.relationship_type = 'Distribuidor')) AND ("opportunity_items"."product_id" IS NULL OR EXISTS (
        SELECT 1 FROM public.products product WHERE product.id = "opportunity_items"."product_id"
        AND product.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid)));
--> statement-breakpoint
GRANT INSERT (product_id, sku) ON public.opportunity_items TO crm_app;
