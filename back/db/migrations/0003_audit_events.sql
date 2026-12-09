CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid DEFAULT NULLIF(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"actor_id" uuid DEFAULT NULLIF(current_setting('app.user_id', true), '')::uuid NOT NULL,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_events_action_check" CHECK (length("audit_events"."action") <= 120 AND "audit_events"."action" ~ '^[a-z][a-z0-9_.]*$'),
	CONSTRAINT "audit_events_entity_check" CHECK (length("audit_events"."entity") <= 80 AND "audit_events"."entity" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "audit_events_before_object_check" CHECK ("audit_events"."before" IS NULL OR jsonb_typeof("audit_events"."before") = 'object'),
	CONSTRAINT "audit_events_after_object_check" CHECK ("audit_events"."after" IS NULL OR jsonb_typeof("audit_events"."after") = 'object')
);
--> statement-breakpoint
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_organization_occurred_idx" ON "audit_events" USING btree ("organization_id","occurred_at");--> statement-breakpoint
CREATE POLICY "audit_events_admin_read" ON "audit_events" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("audit_events"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
            SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid AND actor.status = 'active' AND actor.role = 'admin'
        ));--> statement-breakpoint
CREATE POLICY "audit_events_actor_insert" ON "audit_events" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("audit_events"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND "audit_events"."actor_id" = NULLIF(current_setting('app.user_id', true), '')::uuid
            AND EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
                AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "audit_events_identity_link_insert" ON "audit_events" AS PERMISSIVE FOR INSERT TO "crm_migrator" WITH CHECK ("audit_events"."action" = 'profile.identity_linked' AND "audit_events"."entity" = 'profiles'
            AND "audit_events"."entity_id" = "audit_events"."actor_id"
            AND "audit_events"."before" = '{"auth_linked":false,"microsoft_linked":false}'::jsonb
            AND "audit_events"."after" = '{"auth_linked":true,"microsoft_linked":true}'::jsonb
            AND EXISTS (SELECT 1 FROM public.profiles AS linked WHERE linked.id = "audit_events"."actor_id"
                AND linked.organization_id = "audit_events"."organization_id" AND linked.status = 'active'
                AND linked.auth_user_id IS NOT NULL AND linked.ms_oid IS NOT NULL));
--> statement-breakpoint
ALTER TABLE public.audit_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.audit_events FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT SELECT ON public.audit_events TO crm_app, crm_ops, crm_backup;
--> statement-breakpoint
GRANT INSERT (action, entity, entity_id, "before", "after") ON public.audit_events TO crm_app, crm_ops;
--> statement-breakpoint
-- AD-17: reusable invoker guard; TG_ARGV[0] names the organization's key.
-- crm_ops may seed/repair before an actor exists (human-only AD-5 role).
-- crm_migrator may run migrations/backfills and owns resolve_actor, whose
-- first-login binding necessarily precedes context (AD-16). This exemption
-- changes neither grants nor RLS. No runtime role inherits either role.
CREATE FUNCTION public.require_actor_context()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    request_actor_id uuid;
    request_organization_id uuid;
    organization_column text := coalesce(TG_ARGV[0], 'organization_id');
BEGIN
    IF current_user IN ('crm_ops', 'crm_migrator') THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END IF;

    request_actor_id := nullif(current_setting('app.user_id', true), '')::uuid;
    request_organization_id := nullif(current_setting('app.organization_id', true), '')::uuid;
    IF request_actor_id IS NULL OR request_organization_id IS NULL THEN
        RAISE EXCEPTION 'CRM_ACTOR_CONTEXT_REQUIRED' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles AS actor WHERE actor.id = request_actor_id
        AND actor.organization_id = request_organization_id AND actor.status = 'active') THEN
        RAISE EXCEPTION 'CRM_ACTOR_CONTEXT_INVALID' USING ERRCODE = '42501';
    END IF;
    IF TG_OP IN ('UPDATE', 'DELETE') AND
        (to_jsonb(OLD) ->> organization_column)::uuid IS DISTINCT FROM request_organization_id THEN
        RAISE EXCEPTION 'CRM_ACTOR_ORGANIZATION_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') AND
        (to_jsonb(NEW) ->> organization_column)::uuid IS DISTINCT FROM request_organization_id THEN
        RAISE EXCEPTION 'CRM_ACTOR_ORGANIZATION_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.require_actor_context() FROM PUBLIC, crm_app, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
CREATE TRIGGER profiles_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('organization_id');
--> statement-breakpoint
CREATE TRIGGER organizations_actor_context BEFORE INSERT OR UPDATE OR DELETE ON public.organizations
    FOR EACH ROW EXECUTE FUNCTION public.require_actor_context('id');
--> statement-breakpoint
-- AD-16 / NFR-20: resolve_actor remains the only SECURITY DEFINER, owned by
-- crm_migrator with fixed search_path. The owner-only INSERT policy above is
-- restricted to self identity-link events and flags, under FORCE RLS. It avoids
-- installing actor settings outside withActor or exposing provider identifiers.
CREATE OR REPLACE FUNCTION public.resolve_actor(p_auth_user_id text, p_oid uuid, p_email text)
RETURNS TABLE (profile_id uuid, organization_id uuid, role text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    matched public.profiles%ROWTYPE;
BEGIN
    IF p_auth_user_id IS NULL OR length(btrim(p_auth_user_id)) = 0 OR p_oid IS NULL THEN RETURN; END IF;
    SELECT p.* INTO matched FROM public.profiles AS p WHERE p.ms_oid = p_oid FOR UPDATE;
    IF NOT FOUND THEN
        IF p_email IS NULL OR length(btrim(p_email)) = 0 THEN RETURN; END IF;
        SELECT p.* INTO matched FROM public.profiles AS p
        WHERE lower(p.email) = lower(btrim(p_email)) FOR UPDATE;
        IF NOT FOUND THEN RETURN; END IF;
    END IF;
    IF matched.status <> 'active' THEN RETURN; END IF;
    IF matched.ms_oid IS NULL AND matched.auth_user_id IS NULL THEN
        UPDATE public.profiles AS p SET auth_user_id = p_auth_user_id, ms_oid = p_oid, updated_at = now()
        WHERE p.id = matched.id;
        INSERT INTO public.audit_events (organization_id, actor_id, action, entity, entity_id, "before", "after")
        VALUES (matched.organization_id, matched.id, 'profile.identity_linked', 'profiles', matched.id,
            '{"auth_linked":false,"microsoft_linked":false}'::jsonb,
            '{"auth_linked":true,"microsoft_linked":true}'::jsonb);
    ELSIF matched.ms_oid IS DISTINCT FROM p_oid OR matched.auth_user_id IS DISTINCT FROM p_auth_user_id THEN
        RETURN;
    END IF;
    RETURN QUERY SELECT matched.id, matched.organization_id, matched.role;
EXCEPTION WHEN unique_violation THEN
    RETURN;
END;
$$;
