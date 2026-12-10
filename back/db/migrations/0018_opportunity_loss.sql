ALTER TABLE "deals" ADD COLUMN "loss_reason" text;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "loss_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_loss_reason_check" CHECK ("deals"."loss_reason" IN ('price', 'competitor', 'feature', 'timing', 'ghosted', 'other'));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_loss_check" CHECK (("deals"."stage" = 'lost') = ("deals"."loss_reason" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_loss_notes_check" CHECK (length("deals"."loss_notes") <= 2000);
--> statement-breakpoint
GRANT UPDATE (lost_at, loss_reason, loss_notes) ON TABLE public.deals TO crm_app;
