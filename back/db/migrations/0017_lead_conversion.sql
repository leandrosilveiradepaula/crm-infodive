ALTER TABLE "leads" ADD COLUMN "conversion_receipt" jsonb;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_conversion_status_check" CHECK ("leads"."conversion_receipt" IS NULL OR "leads"."status" = 'Convertido');
--> statement-breakpoint
GRANT UPDATE (conversion_receipt) ON public.leads TO crm_app;
--> statement-breakpoint
GRANT INSERT (owner_id) ON public.deals TO crm_app;
