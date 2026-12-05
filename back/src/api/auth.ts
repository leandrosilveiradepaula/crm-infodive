import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '../lib/supabase/admin';
import { getSession } from '../lib/session';
import { getRequestContext } from '../lib/request-context';
import { UserService } from '../services/UserService';
import { logOperationalError } from '../lib/operational-telemetry';

export type LoginResult =
    | { ok: true; redirectTo: '/dashboard' }
    | { ok: false; error: string };

export type SignupResult =
    | { ok: true; success: string }
    | { ok: false; error: string };

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export async function validateInvite(token: string) {
    if (!token) return { success: false as const, error: 'Token não fornecido.' };
    return await UserService.validateInvitation(token);
}

export async function loginUser(formData: FormData): Promise<LoginResult> {
    const email = formData.get('email');
    const password = formData.get('password');

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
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
    const { data: profile, error: profileError } = await adminClient
        .from('profiles')
        .select('organization_id,status')
        .eq('id', data.user.id)
        .maybeSingle();

    if (
        profileError ||
        !profile ||
        profile.status !== 'active' ||
        typeof profile.organization_id !== 'string' ||
        !UUID.test(profile.organization_id)
    ) {
        return {
            ok: false,
            error: 'Conta sem organização ativa. Entre em contato com o administrador.',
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
    const rawInviteToken = formData.get('invite_token');
    const rawPassword = formData.get('password');
    const rawName = formData.get('name');

    const invite_token = typeof rawInviteToken === 'string' ? rawInviteToken : '';
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    const name = typeof rawName === 'string' ? rawName : '';

    if (!invite_token) {
        return {
            ok: false,
            error: 'Este sistema é exclusivo para convidados. Utilize um link de convite válido.',
        };
    }

    // 1. Validate the invite token securely on the server
    const inviteRes = await validateInvite(invite_token);

    if (!inviteRes.success || !('data' in inviteRes) || !inviteRes.data) {
        return { ok: false, error: inviteRes.error || 'Convite inválido' };
    }

    const { email, role, organization_id } = inviteRes.data as {
        email: string;
        role: string;
        organization_id: string;
    };

    const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false } },
    );

    // Full name is for display only. Role and organization stay exclusively
    // on the server-owned profile, derived from a verified invitation.
    const userMetadata = { full_name: name };

    // 2. Create user in Supabase Auth
    const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: userMetadata,
        },
    });

    if (error) {
        return { ok: false, error: 'Não foi possível concluir a autenticação.' };
    }

    if (data.user) {
        // 3. Create the profile in public.profiles using admin privileges
        const adminClient = createAdminClient();
        const { error: profileError } = await adminClient.from('profiles').upsert({
            id: data.user.id,
            full_name: name,
            role,
            organization_id,
            status: 'active',
            updated_at: new Date().toISOString(),
        });

        if (profileError) {
            logOperationalError('actions.login.signup_profile', profileError);
        } else {
            // 4. Mark invite as accepted only if profile is created successfully
            await UserService.acceptInvitation(invite_token);
        }
    }

    return { ok: true, success: 'Conta criada! Verifique seu email ou faça login.' };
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
