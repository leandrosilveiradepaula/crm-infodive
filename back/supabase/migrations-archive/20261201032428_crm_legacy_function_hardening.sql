-- Restrict direct execution of trigger-only routines and honor profile RLS.
ALTER FUNCTION public.normalize_casing(text) SET search_path TO pg_catalog, pg_temp;
ALTER FUNCTION public.update_updated_at_column() SET search_path TO pg_catalog, pg_temp;
REVOKE EXECUTE ON FUNCTION public.calculate_deal_health(), public.handle_deal_won_gamification(), public.handle_new_user(), public.log_activity() FROM PUBLIC, anon, authenticated;
ALTER FUNCTION public.is_admin_or_manager() SECURITY INVOKER;
ALTER FUNCTION public.is_manager() SECURITY INVOKER;
DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('calculate_deal_health','handle_deal_won_gamification','handle_new_user','log_activity')
      AND (p.prorettype <> 'trigger'::regtype OR has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE'))
  ) THEN RAISE EXCEPTION 'trigger_acl_hardening_failed'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('is_admin_or_manager','is_manager')
      AND (p.prosecdef OR NOT has_function_privilege('authenticated',p.oid,'EXECUTE'))
  ) THEN RAISE EXCEPTION 'role_helper_hardening_failed'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ('normalize_casing','update_updated_at_column')
      AND NOT coalesce(p.proconfig @> ARRAY['search_path=pg_catalog, pg_temp'],false)
  ) THEN RAISE EXCEPTION 'search_path_hardening_failed'; END IF;
END
$verify$;
