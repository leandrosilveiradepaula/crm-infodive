import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '../lib/supabase/admin';
import { getSession } from '../lib/session';
import { getRequestContext } from '../lib/request-context';
import { isInvitationId, redeemInvitedLogin, startInvitedSignup } from '../lib/invitation-onboarding';
import { logOperationalError } from '../lib/operational-telemetry';

export type LoginResult =
    | { ok: true; redirectTo: '/dashboard' }
    | { ok: false; error: string };

export type SignupResult =
    | { ok: true; success: string }
    | { ok: false; error: string };

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

async function readAuthFormData(request: Request): Promise<FormData> {
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        const body = (await request.json()) as Record<string, unknown>;
        const formData = new FormData();
        if (body && typeof body === 'object' && !Array.isArray(body)) {
            for (const [key, value] of Object.entries(body)) {
                if (typeof value === 'string') {
                    formData.set(key, value);
                }
            }
        }
        return formData;
    }
    return await request.formData();
}

export async function loginUser(formData: FormData): Promise<LoginResult> {
    const email = formData.get('email');
    const password = formData.get('password');
    const inviteToken = formData.get('invite_token');

    if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
        typeof password !== 'string' || !password || password.length > 1024) {
        return { ok: false, error: 'Email ou senha incorretos.' };
    }

    // Use raw supabase-js to avoid setting SSR cookies
    const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false } },
    );

    const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    });

    if (error || !data.user || !data.session) {
        if (error?.message === 'Email not confirmed') {
            return {
                ok: false,
                error: 'Por favor, confirme seu email antes de fazer login. Verifique sua caixa de entrada.',
            };
        }
        if (error?.message?.includes('Invalid login credentials')) {
            return { ok: false, error: 'Email ou senha incorretos.' };
        }
        return { ok: false, error: 'Email ou senha incorretos.' };
    }

    // Fetch tenant and revocation status from the server-owned profile only.
    // JWT user_metadata is user-editable and MUST NEVER control organization.
    const adminClient = createAdminClient();
    const loadProfile = () => adminClient.from('profiles')
        .select('organization_id,status').eq('id', data.user.id).maybeSingle();
    let { data: profile, error: profileError } = await loadProfile();

    // Only an unassigned, active profile may redeem a token. Existing tenant
    // membership and archived profiles must never be overwritten by an invite.
    if (!profileError && profile?.status === 'active' && profile.organization_id === null && isInvitationId(inviteToken)) {
        const redeemedOrg = await redeemInvitedLogin(supabase, inviteToken, data.user.id, data.session.access_token, email);
        if (!redeemedOrg) return { ok: false, error: 'Não foi possível ativar o convite. Procure o administrador.' };
        ({ data: profile, error: profileError } = await loadProfile());
        if (profile?.organization_id !== redeemedOrg) return { ok: false, error: 'Vínculo do convite não confirmado.' };
    }
    if (profileError || !profile || profile.status !== 'active' || !isInvitationId(profile.organization_id)) {
        return {
            ok: false,
            error: 'Conta sem organização ativa. Use o link de convite válido ou procure o administrador.',
        };
    }
    const organizationId = profile.organization_id;

    // Save session
    const session = await getSession();
    session.destroy();

    const newSession = await getSession();
    newSession.userId = data.user.id;
    newSession.organizationId = organizationId;
    newSession.isLoggedIn = true;
    await newSession.save();

    // Store JWT in httpOnly cookie (used by middleware to build X-Supabase-Token header)
    const ctx = getRequestContext();
    // Never inherit another CRM login's mailbox or unfinished OAuth intent.
    for (const name of [
        'crm_provider_token',
        'crm_refresh_token',
        'crm_mail_binding',
        'crm_mail_intent',
    ]) {
        ctx.deleteCookie(name);
    }
    ctx.setCookie('crm_access_token', data.session.access_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7, // 1 week
    });

    return { ok: true, redirectTo: '/dashboard' };
}

export async function signupUser(formData: FormData): Promise<SignupResult> {
    const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const result = await startInvitedSignup(
        supabase,
        formData.get('invite_token'),
        formData.get('name'),
        formData.get('password'),
    );
    return result.error ? { ok: false, error: result.error } : { ok: true, success: result.success ?? '' };
}

export async function handleLoginApi(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
        return Response.json(
            { ok: false, error: 'Method not allowed' },
            { status: 405, headers: NO_STORE_HEADERS },
        );
    }

    let formData: FormData;
    try {
        formData = await readAuthFormData(request);
    } catch {
        return Response.json(
            { ok: false, error: 'Payload inválido.' },
            { status: 400, headers: NO_STORE_HEADERS },
        );
    }

    try {
        const result = await loginUser(formData);
        return Response.json(result, {
            status: result.ok ? 200 : 401,
            headers: NO_STORE_HEADERS,
        });
    } catch (error) {
        logOperationalError('api.auth.login', error);
        return Response.json(
            { ok: false, error: 'Erro interno ao processar a autenticação.' },
            { status: 500, headers: NO_STORE_HEADERS },
        );
    }
}

export async function handleSignupApi(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
        return Response.json(
            { ok: false, error: 'Method not allowed' },
            { status: 405, headers: NO_STORE_HEADERS },
        );
    }

    let formData: FormData;
    try {
        formData = await readAuthFormData(request);
    } catch {
        return Response.json(
            { ok: false, error: 'Payload inválido.' },
            { status: 400, headers: NO_STORE_HEADERS },
        );
    }

    try {
        const result = await signupUser(formData);
        return Response.json(result, {
            status: result.ok ? 200 : 400,
            headers: NO_STORE_HEADERS,
        });
    } catch (error) {
        logOperationalError('api.auth.signup', error);
        return Response.json(
            { ok: false, error: 'Não foi possível concluir a autenticação.' },
            { status: 500, headers: NO_STORE_HEADERS },
        );
    }
}
