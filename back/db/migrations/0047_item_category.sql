ALTER TABLE "opportunity_items" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD COLUMN "category" text;--> statement-breakpoint
-- Story 13.4: hardware was the presumed category of an Item with no catalog Product; the stored Items keep that value.
UPDATE "opportunity_items" SET "category" = 'hardware' WHERE "product_id" IS NULL;--> statement-breakpoint
UPDATE "sales_order_items" SET "category" = 'hardware' WHERE "product_id" IS NULL;--> statement-breakpoint
ALTER TABLE "opportunity_items" ADD CONSTRAINT "opportunity_items_category_check" CHECK ("opportunity_items"."category" IN ('hardware', 'software', 'services')
            AND ("opportunity_items"."product_id" IS NOT NULL OR "opportunity_items"."category" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "sales_order_items" ADD CONSTRAINT "sales_order_items_category_check" CHECK ("sales_order_items"."category" IN ('hardware', 'software', 'services'));--> statement-breakpoint
GRANT INSERT (category) ON public.opportunity_items TO crm_app;--> statement-breakpoint
GRANT UPDATE (category) ON public.opportunity_items TO crm_app;--> statement-breakpoint
GRANT INSERT (category) ON public.sales_order_items TO crm_app;
