-- AD-16: profiles deliberately has ENABLE RLS without FORCE. Its owner,
-- crm_migrator, can resolve the first login through resolve_actor before there
-- is an organization context. Runtime roles never own this table or function.
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"auth_user_id" text,
	"ms_oid" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_auth_user_id_unique" UNIQUE("auth_user_id"),
	CONSTRAINT "profiles_ms_oid_unique" UNIQUE("ms_oid"),
	CONSTRAINT "profiles_name_not_blank" CHECK (length(btrim("profiles"."name")) > 0),
	CONSTRAINT "profiles_email_not_blank" CHECK (length(btrim("profiles"."email")) > 0 AND "profiles"."email" = btrim("profiles"."email")),
	CONSTRAINT "profiles_role_check" CHECK ("profiles"."role" IN ('admin', 'vendedor', 'operacoes')),
	CONSTRAINT "profiles_status_check" CHECK ("profiles"."status" IN ('active', 'archived')),
	CONSTRAINT "profiles_identity_pair_check" CHECK (("profiles"."auth_user_id" IS NULL AND "profiles"."ms_oid" IS NULL)
            OR ("profiles"."auth_user_id" IS NOT NULL AND length(btrim("profiles"."auth_user_id")) > 0 AND "profiles"."ms_oid" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "profiles_organization_id_idx" ON "profiles" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_email_lower_unique" ON "profiles" USING btree (lower("email"));--> statement-breakpoint
CREATE POLICY "profiles_tenant_read" ON "profiles" AS PERMISSIVE FOR SELECT TO "crm_app" USING ("profiles"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "profiles_admin_insert" ON "profiles" AS PERMISSIVE FOR INSERT TO "crm_app" WITH CHECK ("profiles"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
));--> statement-breakpoint
CREATE POLICY "profiles_admin_update" ON "profiles" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("profiles"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
)) WITH CHECK ("profiles"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid AND EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = NULLIF(current_setting('app.user_id', true), '')::uuid
      AND actor.organization_id = NULLIF(current_setting('app.organization_id', true), '')::uuid
      AND actor.status = 'active' AND actor.role = 'admin'
));
--> statement-breakpoint
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, crm_app, crm_public;
--> statement-breakpoint
GRANT SELECT ON TABLE public.profiles TO crm_app, crm_backup;
--> statement-breakpoint
GRANT INSERT (organization_id, name, email, role, status) ON public.profiles TO crm_app;
--> statement-breakpoint
GRANT UPDATE (name, email, role, status, updated_at) ON public.profiles TO crm_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO crm_ops;
--> statement-breakpoint
-- The app edits its organization but never deletes it.
REVOKE DELETE ON public.organizations FROM crm_app;
--> statement-breakpoint
-- Inventory NFR-20 / AD-16: the sole SECURITY DEFINER function, owned by
-- crm_migrator. Exception to tenant context only for trusted provider identity.
-- crm_app is server-only; provider claims must be verified before calling it.
CREATE FUNCTION public.resolve_actor(p_auth_user_id text, p_oid uuid, p_email text)
RETURNS TABLE (profile_id uuid, organization_id uuid, role text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    matched public.profiles%ROWTYPE;
BEGIN
    IF p_auth_user_id IS NULL OR length(btrim(p_auth_user_id)) = 0 OR p_oid IS NULL THEN
        RETURN;
    END IF;

    SELECT p.* INTO matched FROM public.profiles AS p
    WHERE p.ms_oid = p_oid FOR UPDATE;

    IF NOT FOUND THEN
        IF p_email IS NULL OR length(btrim(p_email)) = 0 THEN RETURN; END IF;
        -- Lock even an already linked row: concurrent first logins must inspect
        -- the committed identity after waiting, rather than overwrite the link.
        SELECT p.* INTO matched FROM public.profiles AS p
        WHERE lower(p.email) = lower(btrim(p_email)) FOR UPDATE;
        IF NOT FOUND THEN RETURN; END IF;
    END IF;

    IF matched.status <> 'active' THEN RETURN; END IF;
    IF matched.ms_oid IS NULL AND matched.auth_user_id IS NULL THEN
        UPDATE public.profiles AS p
        SET auth_user_id = p_auth_user_id, ms_oid = p_oid, updated_at = now()
        WHERE p.id = matched.id;
    ELSIF matched.ms_oid IS DISTINCT FROM p_oid
        OR matched.auth_user_id IS DISTINCT FROM p_auth_user_id THEN
        RETURN;
    END IF;

    RETURN QUERY SELECT matched.id, matched.organization_id, matched.role;
EXCEPTION WHEN unique_violation THEN
    -- A login identifier already bound elsewhere must never reassign a profile.
    RETURN;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.resolve_actor(text, uuid, text) FROM PUBLIC, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.resolve_actor(text, uuid, text) TO crm_app;
