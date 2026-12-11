ALTER TABLE "opportunity_items" ADD COLUMN "purchased" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
GRANT UPDATE (purchased) ON public.opportunity_items TO crm_app;
