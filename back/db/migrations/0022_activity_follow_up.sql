ALTER TABLE "activities" DROP CONSTRAINT "activities_source";--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "dedup_key" text;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_dedup_key_unique" UNIQUE("organization_id","dedup_key");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_source" CHECK ("activities"."source" IN ('manual', 'reminder', 'automation'));
--> statement-breakpoint
GRANT INSERT (dedup_key) ON TABLE public.activities TO crm_app;
