-- Story 4.2 / AD-16 / NFR-20: separa leitura por requisição (sem UPDATE e sem FOR UPDATE)
-- de login confirmado (grava profiles.last_login_at = now() com lock da linha), mantendo
-- public.resolve_actor(text, uuid, text, boolean) como a única função SECURITY DEFINER
-- do inventário, dona crm_migrator e com search_path vazio.
DROP FUNCTION public.resolve_actor(text, uuid, text);
--> statement-breakpoint
CREATE FUNCTION public.resolve_actor(
    p_auth_user_id text,
    p_oid uuid,
    p_email text,
    p_record_login boolean DEFAULT false
)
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

    IF NOT COALESCE(p_record_login, false) THEN
        -- Leitura pura para resolução por requisição: sem FOR UPDATE e sem UPDATE,
        -- preservando profiles.last_login_at e evitando serialização de requisições concorrentes.
        SELECT p.* INTO matched
        FROM public.profiles AS p
        WHERE p.ms_oid = p_oid;

        IF FOUND THEN
            IF matched.status <> 'active'
                OR matched.auth_user_id IS DISTINCT FROM p_auth_user_id THEN
                RETURN;
            END IF;
            RETURN QUERY SELECT matched.id, matched.organization_id, matched.role;
            RETURN;
        END IF;
    ELSE
        -- Login confirmado de perfil já vinculado: trava a linha e atualiza last_login_at.
        SELECT p.* INTO matched
        FROM public.profiles AS p
        WHERE p.ms_oid = p_oid
        FOR UPDATE;

        IF FOUND THEN
            IF matched.status <> 'active'
                OR matched.auth_user_id IS DISTINCT FROM p_auth_user_id THEN
                RETURN;
            END IF;
            UPDATE public.profiles AS p
            SET last_login_at = now()
            WHERE p.id = matched.id;
            RETURN QUERY SELECT matched.id, matched.organization_id, matched.role;
            RETURN;
        END IF;
    END IF;

    -- Não encontrado por ms_oid: tenta vínculo de primeiro login por e-mail sem diferenciar maiúsculas.
    IF p_email IS NULL OR length(btrim(p_email)) = 0 THEN
        RETURN;
    END IF;

    -- Lock mesmo para linha já vinculada: logins concorrentes inspecionam a identidade
    -- já gravada após aguardar, sem sobrescrever o vínculo existente.
    SELECT p.* INTO matched
    FROM public.profiles AS p
    WHERE lower(p.email) = lower(btrim(p_email))
    FOR UPDATE;

    IF NOT FOUND OR matched.status <> 'active' THEN
        RETURN;
    END IF;

    IF matched.ms_oid IS NULL AND matched.auth_user_id IS NULL THEN
        UPDATE public.profiles AS p
        SET auth_user_id = p_auth_user_id,
            ms_oid = p_oid,
            last_login_at = now(),
            updated_at = now()
        WHERE p.id = matched.id;

        INSERT INTO public.audit_events (
            organization_id, actor_id, action, entity, entity_id, "before", "after"
        )
        VALUES (
            matched.organization_id,
            matched.id,
            'profile.identity_linked',
            'profiles',
            matched.id,
            '{"auth_linked":false,"microsoft_linked":false}'::jsonb,
            '{"auth_linked":true,"microsoft_linked":true}'::jsonb
        );
    ELSIF matched.ms_oid IS DISTINCT FROM p_oid
        OR matched.auth_user_id IS DISTINCT FROM p_auth_user_id THEN
        RETURN;
    ELSIF COALESCE(p_record_login, false) THEN
        UPDATE public.profiles AS p
        SET last_login_at = now()
        WHERE p.id = matched.id;
    END IF;

    RETURN QUERY SELECT matched.id, matched.organization_id, matched.role;
EXCEPTION WHEN unique_violation THEN
    -- Identificador já vinculado a outro perfil nunca pode reatribuir perfil.
    RETURN;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.resolve_actor(text, uuid, text, boolean) FROM PUBLIC, crm_public, crm_ops, crm_backup;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.resolve_actor(text, uuid, text, boolean) TO crm_app;
