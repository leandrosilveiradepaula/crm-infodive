ALTER TABLE "profiles" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "theme_preference" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_theme_preference_check" CHECK ("profiles"."theme_preference" IS NULL OR "profiles"."theme_preference" IN ('light', 'dark'));--> statement-breakpoint
CREATE POLICY "profiles_self_update" ON "profiles" AS PERMISSIVE FOR UPDATE TO "crm_app" USING ("profiles"."id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND "profiles"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid) WITH CHECK ("profiles"."id" = NULLIF(current_setting('app.user_id', true), '')::uuid AND "profiles"."organization_id" = NULLIF(current_setting('app.organization_id', true), '')::uuid);--> statement-breakpoint
GRANT UPDATE (phone, theme_preference) ON public.profiles TO crm_app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.crm_profiles_guard_self_update() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  actor_is_admin boolean;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'O identificador do perfil não pode ser alterado' USING ERRCODE = '42501';
  END IF;
  -- Only a self-edit is checked here. Admin edits of other profiles go through
  -- profiles_admin_update, and first-login linking runs without an actor.
  IF NEW.id IS DISTINCT FROM NULLIF(current_setting('app.user_id', true), '')::uuid THEN
    RETURN NEW;
  END IF;
  IF NEW.role IS NOT DISTINCT FROM OLD.role
    AND NEW.status IS NOT DISTINCT FROM OLD.status
    AND NEW.email IS NOT DISTINCT FROM OLD.email
    AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id THEN
    RETURN NEW;
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.profiles AS actor
    WHERE actor.id = OLD.id
      AND actor.organization_id = OLD.organization_id
      AND actor.status = 'active'
      AND actor.role = 'admin'
  ) INTO actor_is_admin;
  IF NOT actor_is_admin THEN
    RAISE EXCEPTION 'Papel, situação, e-mail e Organização só mudam por um Admin ativo' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "profiles_guard_self_update" BEFORE UPDATE ON "profiles" FOR EACH ROW EXECUTE FUNCTION public.crm_profiles_guard_self_update();
