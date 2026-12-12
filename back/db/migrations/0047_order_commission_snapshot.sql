ALTER TABLE "sales_orders" ADD COLUMN "commission_snapshot" jsonb;--> statement-breakpoint
GRANT INSERT (commission_snapshot) ON public.sales_orders TO crm_app;
