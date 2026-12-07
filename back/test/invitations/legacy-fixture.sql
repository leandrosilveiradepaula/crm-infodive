-- Disposable local Supabase only. Model observed profile defaults and broad invite ACL.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM auth.users) OR to_regclass('public.profiles') IS NOT NULL THEN
  RAISE EXCEPTION 'CRM_INVITATION_FIXTURE_NOT_PRISTINE';
 END IF;
END $$;
CREATE TABLE public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 full_name text,email text,role text DEFAULT 'vendedor',roles text[] DEFAULT ARRAY[]::text[],
 organization_id uuid,status text DEFAULT 'active',updated_at timestamptz DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.profiles TO service_role;
CREATE POLICY fixture_profiles_self ON public.profiles FOR SELECT TO authenticated USING(id=auth.uid());
CREATE FUNCTION public.qa_invite_auth_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.profiles(id,full_name,email,role) VALUES(new.id,new.raw_user_meta_data->>'full_name',new.email,'vendedor');
 RETURN new;
END $$;
CREATE TRIGGER qa_invite_auth_profile AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.qa_invite_auth_profile();
REVOKE ALL ON FUNCTION public.qa_invite_auth_profile() FROM PUBLIC,anon,authenticated;
CREATE TABLE public.audit_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_name text NOT NULL,organization_id uuid,action text NOT NULL,category text,details text);
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.audit_logs TO service_role;
COMMIT;
