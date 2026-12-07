import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from './supabase/admin';
import { ROLE_PERMISSIONS } from '../contracts/permission-matrix';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isInvitationId(value: unknown): value is string {
    return typeof value === 'string' && UUID.test(value);
}
function normalizedEmail(value: unknown): string | null {
    if (typeof value !== 'string' || value.length > 254 || !EMAIL.test(value.trim())) return null;
    return value.trim().toLowerCase();
}
function normalizedRole(value: unknown): string | null {
    const role = value === 'sales' ? 'vendedor' : value;
    return typeof role === 'string' && Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, role) ? role : null;
}

/** This server-only lookup starts Auth signup; never grants CRM membership. */
export async function startInvitedSignup(client: SupabaseClient, token: unknown, name: unknown, password: unknown): Promise<{ error: string; success?: never } | { success: string; error?: never }> {
    const failure = { error: 'Não foi possível iniciar o cadastro. Verifique o convite ou procure o administrador.' };
    if (!isInvitationId(token) || typeof name !== 'string' || !name.trim() || name.length > 160 ||
        typeof password !== 'string' || password.length < 6 || password.length > 1024) return failure;
    try {
        const { data, error } = await createAdminClient().from('invitations')
            .select('email,expires_at,role').eq('id', token).eq('status', 'pending').maybeSingle();
        const email = normalizedEmail(data?.email);
        if (error || !data || !email || !normalizedRole(data.role) || !(Date.parse(data.expires_at) > Date.now())) return failure;
        const result = await client.auth.signUp({ email, password, options: { data: { full_name: name.trim() } } });
        if (result.error) return failure;
        // Supabase can return an obfuscated user for an existing address. Neither
        // data.user nor a signup response authorizes profile/tenant mutation.
        return { success: 'Solicitação recebida. Confirme seu e-mail, se necessário, e entre usando este mesmo link de convite e sua senha.' };
    } catch {
        return failure;
    }
}

/** The verified Auth identity comes from a successful password sign-in, not input. */
export async function redeemInvitedLogin(client: SupabaseClient, token: unknown, userId: string, accessToken: string, emailInput: unknown): Promise<string | null> {
    if (!isInvitationId(token) || !isInvitationId(userId) || !accessToken) return null;
    try {
        const { data, error } = await client.auth.getUser(accessToken);
        const user = data?.user;
        const email = normalizedEmail(user?.email);
        if (error || user?.id !== userId || !email || email !== normalizedEmail(emailInput) ||
            !user.email_confirmed_at || !Number.isFinite(Date.parse(user.email_confirmed_at))) return null;
        const { data: receipt, error: rpcError } = await createAdminClient().rpc('crm_redeem_invitation_atomic', {
            p_invite: token, p_user: userId, p_email: email,
        });
        if (rpcError || receipt?.success !== true || receipt.user_id !== userId || !isInvitationId(receipt.organization_id)) return null;
        return receipt.organization_id;
    } catch {
        return null;
    }
}

/** Permission is rechecked by the transaction as well as by the Server Action. */
export async function issueInvitation(emailInput: unknown, roleInput: unknown, organizationId: string, actorId: string): Promise<{ success: false; error: string; inviteId?: never } | { success: true; inviteId: string; error?: never }> {
    const failure = { success: false as const, error: 'Geração do convite não confirmada.' };
    const email = normalizedEmail(emailInput), role = normalizedRole(roleInput);
    if (!email || !role || !isInvitationId(organizationId) || !isInvitationId(actorId)) return failure;
    try {
        const { data, error } = await createAdminClient().rpc('crm_create_invitation_atomic', {
            p_org: organizationId, p_actor: actorId, p_email: email, p_role: role,
        });
        if (error || data?.success !== true || !isInvitationId(data.id) || data.organization_id !== organizationId || data.role !== role) return failure;
        return { success: true, inviteId: data.id as string };
    } catch {
        return failure;
    }
}
