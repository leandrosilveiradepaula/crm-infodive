CREATE TABLE "activity_monitoring_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"admin_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"inactivity_days" integer NOT NULL,
	CONSTRAINT "activity_monitoring_rules_admin_seller_unique" UNIQUE("organization_id","admin_id","seller_id"),
	CONSTRAINT "activity_monitoring_rules_inactivity_days" CHECK ("activity_monitoring_rules"."inactivity_days" BETWEEN 1 AND 365)
);
--> statement-breakpoint
ALTER TABLE "activity_monitoring_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "activities" DROP CONSTRAINT "activities_single_link";--> statement-breakpoint
ALTER TABLE "activities" DROP CONSTRAINT "activities_source";--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "account_id" uuid;--> statement-breakpoint
ALTER TABLE "activity_monitoring_rules" ADD CONSTRAINT "activity_monitoring_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_monitoring_rules" ADD CONSTRAINT "activity_monitoring_rules_admin_id_profiles_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_monitoring_rules" ADD CONSTRAINT "activity_monitoring_rules_seller_id_profiles_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_account_idx" ON "activities" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_personal_reminder_fields" CHECK (
            ("activities"."source" = 'personal_reminder' AND "activities"."due_date" IS NOT NULL AND "activities"."type" = 'task'
                AND num_nonnulls("activities"."account_id", "activities"."deal_id") = 1)
            OR ("activities"."source" <> 'personal_reminder' AND "activities"."account_id" IS NULL));--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_single_link" CHECK (num_nonnulls("activities"."lead_id", "activities"."deal_id", "activities"."account_id") <= 1);--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_source" CHECK ("activities"."source" IN ('manual', 'reminder', 'automation', 'personal_reminder'));--> statement-breakpoint
CREATE POLICY "activity_monitoring_rules_read" ON "activity_monitoring_rules" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("activity_monitoring_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "activity_monitoring_rules"."admin_id" = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.role = 'admin' AND actor.status = 'active'));--> statement-breakpoint
CREATE POLICY "activity_monitoring_rules_insert" ON "activity_monitoring_rules" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("activity_monitoring_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "activity_monitoring_rules"."admin_id" = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.role = 'admin' AND actor.status = 'active') AND EXISTS (SELECT 1 FROM public.profiles seller WHERE seller.id = "activity_monitoring_rules"."seller_id"
        AND seller.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND seller.role = 'vendedor' AND seller.status = 'active'));--> statement-breakpoint
CREATE POLICY "activity_monitoring_rules_update" ON "activity_monitoring_rules" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("activity_monitoring_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "activity_monitoring_rules"."admin_id" = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.role = 'admin' AND actor.status = 'active')) WITH CHECK ("activity_monitoring_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "activity_monitoring_rules"."admin_id" = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.role = 'admin' AND actor.status = 'active'));--> statement-breakpoint
CREATE POLICY "activity_monitoring_rules_delete" ON "activity_monitoring_rules" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("activity_monitoring_rules"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "activity_monitoring_rules"."admin_id" = NULLIF(current_setting('app.user_id', true), '')::uuid
        AND EXISTS (SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.role = 'admin' AND actor.status = 'active'));--> statement-breakpoint
ALTER POLICY "activities_insert" ON "activities" TO crm_app WITH CHECK ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND ("activities"."source" <> 'personal_reminder' OR ("activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor'
    ))) AND EXISTS (SELECT 1 FROM public.profiles owner
        WHERE owner.id = "activities"."owner_id" AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
ALTER POLICY "activities_update" ON "activities" TO crm_app USING ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND ("activities"."source" <> 'personal_reminder' OR ("activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor'
    )))) WITH CHECK ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND ("activities"."source" <> 'personal_reminder' OR ("activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
          AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'vendedor'
    ))));--> statement-breakpoint
ALTER POLICY "activities_delete" ON "activities" TO crm_app USING ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND "activities"."source" <> 'personal_reminder');
--> statement-breakpoint
ALTER TABLE public.activity_monitoring_rules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
GRANT SELECT ON public.activity_monitoring_rules TO crm_app, crm_backup;
--> statement-breakpoint
GRANT INSERT (seller_id, inactivity_days) ON public.activity_monitoring_rules TO crm_app;
--> statement-breakpoint
GRANT UPDATE (inactivity_days), DELETE ON public.activity_monitoring_rules TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_monitoring_rules TO crm_ops;
--> statement-breakpoint
CREATE TRIGGER activity_monitoring_rules_actor_context BEFORE INSERT OR UPDATE OR DELETE
    ON public.activity_monitoring_rules FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
GRANT INSERT (account_id), UPDATE (account_id) ON public.activities TO crm_app;
--> statement-breakpoint
CREATE FUNCTION public.require_activity_account_access()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $activity_account$
BEGIN
    IF NEW.account_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.accounts WHERE id = NEW.account_id AND organization_id = NEW.organization_id
    ) THEN
        RAISE EXCEPTION 'CRM_ACTIVITY_ACCOUNT_DENIED' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$activity_account$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.require_activity_account_access() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER activities_account_access BEFORE INSERT OR UPDATE OF account_id, organization_id
    ON public.activities FOR EACH ROW EXECUTE FUNCTION public.require_activity_account_access();
