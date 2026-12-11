ALTER TABLE "organizations" ADD COLUMN "order_invoice_alert_days" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "order_invoice_high_alert_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "order_delivery_alert_days" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "order_inactivity_alert_days" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "opportunity_stagnation_days" integer DEFAULT 14 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_order_invoice_alert_days_check" CHECK ("organizations"."order_invoice_alert_days" BETWEEN 1 AND 365);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_order_invoice_high_alert_days_check" CHECK ("organizations"."order_invoice_high_alert_days" BETWEEN 1 AND 365);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_order_delivery_alert_days_check" CHECK ("organizations"."order_delivery_alert_days" BETWEEN 1 AND 365);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_order_inactivity_alert_days_check" CHECK ("organizations"."order_inactivity_alert_days" BETWEEN 1 AND 365);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_opportunity_stagnation_days_check" CHECK ("organizations"."opportunity_stagnation_days" BETWEEN 1 AND 365);--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_invoice_alert_order_check" CHECK ("organizations"."order_invoice_high_alert_days" >= "organizations"."order_invoice_alert_days");--> statement-breakpoint
GRANT UPDATE (order_invoice_alert_days, order_invoice_high_alert_days, order_delivery_alert_days,
    order_inactivity_alert_days, opportunity_stagnation_days) ON public.organizations TO crm_app;
