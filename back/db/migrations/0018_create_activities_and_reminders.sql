CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"owner_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"lead_id" uuid,
	"deal_id" uuid,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"type" text NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"due_date" date,
	"due_time" text,
	"location" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activities_single_link" CHECK (num_nonnulls("activities"."lead_id", "activities"."deal_id") <= 1),
	CONSTRAINT "activities_title" CHECK (length(btrim("activities"."title")) BETWEEN 1 AND 200),
	CONSTRAINT "activities_priority" CHECK ("activities"."priority" IN ('low', 'medium', 'high', 'urgent')),
	CONSTRAINT "activities_status" CHECK ("activities"."status" IN ('pending', 'in_progress', 'completed', 'cancelled')),
	CONSTRAINT "activities_type" CHECK ("activities"."type" IN ('task', 'meeting', 'call', 'email', 'note')),
	CONSTRAINT "activities_source" CHECK ("activities"."source" IN ('manual', 'reminder'))
);
--> statement-breakpoint
ALTER TABLE "activities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "activity_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"deal_id" uuid NOT NULL,
	"activity_id" uuid,
	"rule" text NOT NULL,
	"rule_day" date NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_reminders_daily_unique" UNIQUE("organization_id","deal_id","owner_id","rule_day","rule"),
	CONSTRAINT "activity_reminders_rule" CHECK ("activity_reminders"."rule" IN ('past_close_date', 'stagnant_stage')),
	CONSTRAINT "activity_reminders_decision" CHECK (("activity_reminders"."status" IN ('pending', 'dismissed') AND "activity_reminders"."activity_id" IS NULL)
            OR ("activity_reminders"."status" = 'accepted' AND "activity_reminders"."activity_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "activity_reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_reminders" ADD CONSTRAINT "activity_reminders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_reminders" ADD CONSTRAINT "activity_reminders_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_org_owner_due_idx" ON "activities" USING btree ("organization_id","owner_id","due_date");--> statement-breakpoint
CREATE INDEX "activities_deal_idx" ON "activities" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX "activities_lead_idx" ON "activities" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "activity_reminders_org_expiry_idx" ON "activity_reminders" USING btree ("organization_id","expires_at");--> statement-breakpoint
CREATE POLICY "activities_read" ON "activities" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ));--> statement-breakpoint
CREATE POLICY "activities_insert" ON "activities" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND EXISTS (SELECT 1 FROM public.profiles owner
        WHERE owner.id = "activities"."owner_id" AND owner.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "activities_update" ON "activities" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    )) WITH CHECK ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ));--> statement-breakpoint
CREATE POLICY "activities_delete" ON "activities" AS PERMISSIVE FOR DELETE TO "crm_app" USING ("activities"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activities"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ));--> statement-breakpoint
CREATE POLICY "activity_reminders_read" ON "activity_reminders" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("activity_reminders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activity_reminders"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ));--> statement-breakpoint
CREATE POLICY "activity_reminders_insert" ON "activity_reminders" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("activity_reminders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activity_reminders"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = "activity_reminders"."deal_id"
        AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND deal.owner_id = "activity_reminders"."owner_id") AND "activity_reminders"."status" = 'pending');--> statement-breakpoint
CREATE POLICY "activity_reminders_decide" ON "activity_reminders" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("activity_reminders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activity_reminders"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND "activity_reminders"."status" = 'pending') WITH CHECK ("activity_reminders"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
          AND actor.status = 'active'
          AND (actor.role = 'admin' OR (actor.role = 'vendedor' AND "activity_reminders"."owner_id" = NULLIF(current_setting('app.user_id', true), '')::uuid))
    ) AND EXISTS (SELECT 1 FROM public.deals deal WHERE deal.id = "activity_reminders"."deal_id"
        AND deal.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND deal.owner_id = "activity_reminders"."owner_id") AND "activity_reminders"."status" IN ('accepted', 'dismissed'));
--> statement-breakpoint
ALTER TABLE public.activities FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.activity_reminders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE public.activities, public.activity_reminders FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT, DELETE ON TABLE public.activities TO crm_app;
--> statement-breakpoint
GRANT INSERT (owner_id, lead_id, deal_id, title, description, type, priority, status, due_date, due_time, location, source, completed_at) ON TABLE public.activities TO crm_app;
--> statement-breakpoint
GRANT UPDATE (lead_id, deal_id, title, description, type, priority, status, due_date, due_time, location, completed_at, updated_at) ON TABLE public.activities TO crm_app;
--> statement-breakpoint
GRANT SELECT ON TABLE public.activity_reminders TO crm_app;
--> statement-breakpoint
GRANT INSERT (owner_id, deal_id, rule, rule_day, expires_at) ON TABLE public.activity_reminders TO crm_app;
--> statement-breakpoint
GRANT UPDATE (status, activity_id, updated_at) ON TABLE public.activity_reminders TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.activities, public.activity_reminders TO crm_ops;
--> statement-breakpoint
GRANT SELECT ON TABLE public.activities, public.activity_reminders TO crm_backup;
--> statement-breakpoint
CREATE TRIGGER activities_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.activities
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER activity_reminders_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.activity_reminders
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
-- Existing activities remain editable after a portfolio transfer. Only changed links need validation.
CREATE FUNCTION public.require_activity_link_access()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $activity_link$
BEGIN
    IF TG_OP = 'UPDATE'
        AND OLD.lead_id IS NOT DISTINCT FROM NEW.lead_id
        AND OLD.deal_id IS NOT DISTINCT FROM NEW.deal_id
        AND OLD.organization_id = NEW.organization_id THEN
        RETURN NEW;
    END IF;
    IF (NEW.lead_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.leads WHERE id = NEW.lead_id AND organization_id = NEW.organization_id
    )) OR (NEW.deal_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.deals WHERE id = NEW.deal_id AND organization_id = NEW.organization_id
    )) THEN
        RAISE EXCEPTION 'CRM_ACTIVITY_LINK_DENIED' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$activity_link$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.require_activity_link_access() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER activities_link_access BEFORE INSERT OR UPDATE ON public.activities
    FOR EACH ROW EXECUTE FUNCTION public.require_activity_link_access();
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.crm_activity_recommendations(uuid, uuid, uuid, boolean);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.crm_resolve_activity_recommendation(uuid, uuid, uuid, text);
