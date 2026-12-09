-- Candidate only: generate canonical migration in disposable CLI workflow.
-- Do not apply to hosted CRM until exact SQL/app release and owner gate.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.invitations IN ACCESS EXCLUSIVE MODE;
DO $gate$
BEGIN
    IF EXISTS (SELECT 1 FROM public.invitations WHERE status='pending' AND expires_at>clock_timestamp()) THEN
        RAISE EXCEPTION 'CRM_INVITATION_REISSUE_REVIEW_REQUIRED';
    END IF;
END $gate$;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.invitations FROM PUBLIC, anon, authenticated;
DO $columns$
DECLARE c text;
BEGIN
    FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='invitations' LOOP
        EXECUTE format('REVOKE SELECT (%I), INSERT (%I), UPDATE (%I), REFERENCES (%I) ON TABLE public.invitations FROM PUBLIC, anon, authenticated', c,c,c,c);
    END LOOP;
END $columns$;
DROP POLICY IF EXISTS "Users can view invitations from their organization" ON public.invitations;
DROP POLICY IF EXISTS "Admins and Managers can create invitations" ON public.invitations;
DROP POLICY IF EXISTS "Admins and Managers can update invitations" ON public.invitations;
DROP POLICY IF EXISTS crm_verified_tenant_boundary ON public.invitations;

CREATE OR REPLACE FUNCTION public.crm_create_invitation_atomic(p_org uuid,p_actor uuid,p_email text,p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE v_id uuid; v_email text := lower(btrim(p_email));
BEGIN
    IF p_org IS NULL OR p_actor IS NULL OR v_email IS NULL OR length(v_email)>254 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR
       p_role IS NULL OR p_role NOT IN ('admin','manager','vendedor','support') THEN
        RAISE EXCEPTION 'CRM_INVITATION_INVALID' USING ERRCODE='22023';
    END IF;
    PERFORM 1 FROM public.profiles WHERE id=p_actor AND organization_id=p_org AND role='admin' AND status='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CRM_INVITATION_DENIED' USING ERRCODE='42501'; END IF;
    -- Serialize cooperating invitations by normalized address. No automatic account merge.
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_email,421));
    IF EXISTS (SELECT 1 FROM public.profiles WHERE lower(btrim(email))=v_email) OR
       EXISTS (SELECT 1 FROM public.invitations WHERE lower(btrim(email))=v_email AND status='pending' AND expires_at>clock_timestamp()) THEN
        RAISE EXCEPTION 'CRM_INVITATION_IDENTITY_CONFLICT' USING ERRCODE='23505';
    END IF;
    INSERT INTO public.invitations(email,role,organization_id,invited_by,status,expires_at)
    VALUES(v_email,p_role,p_org,p_actor,'pending',clock_timestamp()+interval '7 days') RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'CRM_INVITATION_RECEIPT_MISSING'; END IF;
    INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
    VALUES(p_actor::text,p_org,'admin.users.invite.committed','security','Invitation issued; token and email omitted');
    RETURN jsonb_build_object('success',true,'id',v_id,'organization_id',p_org,'role',p_role);
END $fn$;

CREATE OR REPLACE FUNCTION public.crm_redeem_invitation_atomic(p_invite uuid,p_user uuid,p_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE v_inv public.invitations%ROWTYPE; v_profile public.profiles%ROWTYPE; v_count integer;
BEGIN
    -- p_user/p_email are obtained by the trusted server from Auth getUser after
    -- password sign-in. Never expose this RPC to a browser role.
    IF p_invite IS NULL OR p_user IS NULL OR p_email IS NULL OR length(p_email)>254 THEN
        RAISE EXCEPTION 'CRM_INVITATION_INVALID' USING ERRCODE='22023';
    END IF;
    SELECT * INTO v_inv FROM public.invitations WHERE id=p_invite FOR UPDATE;
    IF NOT FOUND OR v_inv.status<>'pending' OR v_inv.expires_at<=clock_timestamp() OR
       v_inv.role NOT IN ('admin','manager','vendedor','support') OR lower(btrim(v_inv.email))<>lower(btrim(p_email)) THEN
        RAISE EXCEPTION 'CRM_INVITATION_DENIED' USING ERRCODE='42501';
    END IF;
    PERFORM 1 FROM public.profiles WHERE id=v_inv.invited_by AND organization_id=v_inv.organization_id AND role='admin' AND status='active' FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CRM_INVITATION_DENIED' USING ERRCODE='42501'; END IF;
    SELECT * INTO v_profile FROM public.profiles WHERE id=p_user FOR UPDATE;
    IF NOT FOUND OR v_profile.organization_id IS NOT NULL OR v_profile.status IS DISTINCT FROM 'active' OR
       v_profile.role IS DISTINCT FROM 'vendedor' OR lower(btrim(v_profile.email)) IS DISTINCT FROM lower(btrim(p_email)) THEN
        RAISE EXCEPTION 'CRM_INVITATION_PROFILE_CONFLICT' USING ERRCODE='42501';
    END IF;
    UPDATE public.profiles SET organization_id=v_inv.organization_id,role=v_inv.role,roles=ARRAY[v_inv.role::text],updated_at=clock_timestamp()
    WHERE id=p_user AND organization_id IS NULL AND status='active';
    GET DIAGNOSTICS v_count=ROW_COUNT;
    IF v_count<>1 THEN RAISE EXCEPTION 'CRM_INVITATION_PROFILE_RECEIPT_MISSING'; END IF;
    UPDATE public.invitations SET status='accepted',updated_at=clock_timestamp() WHERE id=p_invite AND status='pending';
    GET DIAGNOSTICS v_count=ROW_COUNT;
    IF v_count<>1 THEN RAISE EXCEPTION 'CRM_INVITATION_RECEIPT_MISSING'; END IF;
    INSERT INTO public.audit_logs(user_name,organization_id,action,category,details)
    VALUES(p_user::text,v_inv.organization_id,'admin.users.invite.redeemed','security','Verified identity joined organization; token and email omitted');
    RETURN jsonb_build_object('success',true,'user_id',p_user,'organization_id',v_inv.organization_id);
END $fn$;
REVOKE ALL ON FUNCTION public.crm_create_invitation_atomic(uuid,uuid,text,text),public.crm_redeem_invitation_atomic(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_create_invitation_atomic(uuid,uuid,text,text),public.crm_redeem_invitation_atomic(uuid,uuid,text) TO service_role;
DO $verify$
DECLARE r text; p text;
BEGIN
    FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
        FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
            IF has_table_privilege(r,'public.invitations',p) THEN RAISE EXCEPTION 'CRM_INVITATION_CLIENT_GRANT'; END IF;
        END LOOP;
        FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
            IF has_any_column_privilege(r,'public.invitations',p) THEN RAISE EXCEPTION 'CRM_INVITATION_CLIENT_COLUMN_GRANT'; END IF;
        END LOOP;
        IF has_function_privilege(r,'public.crm_create_invitation_atomic(uuid,uuid,text,text)','EXECUTE') OR
           has_function_privilege(r,'public.crm_redeem_invitation_atomic(uuid,uuid,text)','EXECUTE') THEN
            RAISE EXCEPTION 'CRM_INVITATION_CLIENT_RPC_GRANT';
        END IF;
    END LOOP;
    IF NOT has_table_privilege('service_role','public.invitations','SELECT') OR
       NOT has_table_privilege('service_role','public.invitations','INSERT') OR
       NOT has_table_privilege('service_role','public.invitations','UPDATE') THEN
        RAISE EXCEPTION 'CRM_INVITATION_SERVICE_GRANT_MISSING';
    END IF;
END $verify$;
COMMIT;
