'use server';

import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { isInvitationId, redeemInvitedLogin, startInvitedSignup } from '../../lib/invitation-onboarding';

export async function login(formData: FormData) {
    const email = formData.get('email') as string;
    const password = formData.get('password') as string;
    const inviteToken = formData.get('invite_token');
    if (typeof email !== 'string' || email.length > 254 || typeof password !== 'string' || !password || password.length > 1024) {
        return { error: 'Email ou senha incorretos.' };
    }

    // Use raw supabase-js to avoid setting SSR cookies
    const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false } }
    );

    const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    });

    if (error || !data.user || !data.session) {
        if (error?.message === 'Email not confirmed') {
            return { error: 'Por favor, confirme seu email antes de fazer login. Verifique sua caixa de entrada.' };
        }
        if (error?.message?.includes('Invalid login credentials')) {
            return { error: 'Email ou senha incorretos.' };
        }
        return { error: 'Email ou senha incorretos.' };
    }

    // Fetch tenant and revocation status from the server-owned profile only.
    // JWT user_metadata is user-editable and MUST NEVER control organization.
    const adminClient = createAdminClient();
    const loadProfile = () => adminClient.from('profiles')
        .select('organization_id,status').eq('id', data.user!.id).maybeSingle();
    let { data: profile, error: profileError } = await loadProfile();

    // Only an unassigned, active profile may redeem a token. Existing tenant
    // membership and archived profiles must never be overwritten by an invite.
    if (!profileError && profile?.status === 'active' && profile.organization_id === null && isInvitationId(inviteToken)) {
        const redeemedOrg = await redeemInvitedLogin(supabase, inviteToken, data.user.id, data.session.access_token, email);
        if (!redeemedOrg) return { error: 'Não foi possível ativar o convite. Procure o administrador.' };
        ({ data: profile, error: profileError } = await loadProfile());
        if (profile?.organization_id !== redeemedOrg) return { error: 'Vínculo do convite não confirmado.' };
    }
    if (profileError || !profile || profile.status !== 'active' || !isInvitationId(profile.organization_id)) {
        return { error: 'Conta sem organização ativa. Use o link de convite válido ou procure o administrador.' };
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
    const cookieStore = await cookies();
    // Never inherit another CRM login's mailbox or unfinished OAuth intent.
    for (const name of ['crm_provider_token','crm_refresh_token','crm_mail_binding','crm_mail_intent']) cookieStore.delete(name);
    cookieStore.set('crm_access_token', data.session.access_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 60 * 60 * 24 * 7 // 1 week
    });

    revalidatePath('/', 'layout');
    redirect('/');
}

export async function signup(formData: FormData) {
    const supabase = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
    );
    return startInvitedSignup(supabase, formData.get('invite_token'), formData.get('name'), formData.get('password'));
}

export async function logout() {
    const session = await getSession();
    session.destroy();
    
    const cookieStore = await cookies();
    cookieStore.delete('crm_access_token');
    cookieStore.delete('crm_provider_token');
    cookieStore.delete('crm_refresh_token');
    cookieStore.delete('crm_mail_binding');
    cookieStore.delete('crm_mail_intent');
    
    revalidatePath('/', 'layout');
}

export async function getSessionData() {
    const session = await getSession();
    return {
        isLoggedIn: !!session.isLoggedIn,
        userId: session.userId,
    };
}
