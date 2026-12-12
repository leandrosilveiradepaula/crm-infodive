ALTER TABLE "deals" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "allow_sale_cancellation" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_cancelled_by_profiles_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_cancel_check" CHECK (("deals"."cancelled_at" IS NULL) = ("deals"."cancel_reason" IS NULL)
            AND ("deals"."cancelled_at" IS NULL) = ("deals"."cancelled_by" IS NULL)
            AND ("deals"."cancelled_at" IS NULL OR "deals"."stage" = 'won')
            AND ("deals"."cancel_reason" IS NULL OR length(btrim("deals"."cancel_reason")) BETWEEN 1 AND 500));