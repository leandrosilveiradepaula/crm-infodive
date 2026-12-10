import { z } from 'zod';
import { MICROSOFT_AUTH_ERRORS, type MicrosoftAuthErrorCode } from '../contracts/auth';

const uuidSchema = z.uuid();
const emailSchema = z.email();

const DISALLOWED_TENANTS = new Set(['common', 'organizations', 'consumers']);

export interface RawMicrosoftIdTokenClaims {
    readonly tid: string | null;
    readonly oid: string | null;
    readonly email: string | null;
    readonly name: string | null;
    readonly emailVerified: boolean;
}

export interface VerifiedMicrosoftIdentity {
    readonly tid: string;
    readonly oid: string;
    readonly email: string | null;
    readonly name: string;
    readonly emailVerified: boolean;
}

export type MicrosoftIdentityValidationResult =
    | { readonly ok: true; readonly identity: VerifiedMicrosoftIdentity }
    | { readonly ok: false; readonly code: MicrosoftAuthErrorCode; readonly message: string };

function decodeBase64UrlToUtf8(segment: string): string | null {
    if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
        return null;
    }
    const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64 + '='.repeat(padLength);
    try {
        return Buffer.from(padded, 'base64').toString('utf8');
    } catch {
        return null;
    }
}

function readOptionalTrimmedString(record: Record<string, unknown>, key: string): string | null {
    const value = record[key];
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function parseEmailVerified(record: Record<string, unknown>, email: string | null): boolean {
    const raw = record.email_verified;
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (email && Array.isArray(record.verified_primary_email)) {
        return record.verified_primary_email.some(
            (candidate) => typeof candidate === 'string' && candidate.toLowerCase() === email.toLowerCase(),
        );
    }
    return false;
}

/**
 * Extracts only the identity claims governed by AD-6 from a Microsoft OIDC `id_token`.
 *
 * Provider role/group claims (`roles`, `groups`) are intentionally discarded:
 * authorization roles live exclusively in `public.profiles.role`.
 */
export function parseMicrosoftIdTokenClaims(idToken: string): RawMicrosoftIdTokenClaims | null {
    if (typeof idToken !== 'string') return null;
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;

    const payloadJson = decodeBase64UrlToUtf8(parts[1]);
    if (!payloadJson) return null;

    let parsed: unknown;
    try {
        parsed = JSON.parse(payloadJson);
    } catch {
        return null;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return null;
    }

    const record = parsed as Record<string, unknown>;
    // AD-6: use only the optional `email` claim configured in Entra — never fallback to `preferred_username`.
    const email = readOptionalTrimmedString(record, 'email');

    return {
        tid: readOptionalTrimmedString(record, 'tid'),
        oid: readOptionalTrimmedString(record, 'oid'),
        email,
        name: readOptionalTrimmedString(record, 'name'),
        emailVerified: parseEmailVerified(record, email),
    };
}

/**
 * Validates Microsoft identity claims directly against the configured tenant GUID (AD-6).
 *
 * Never trusts only the provider's `iss` claim: `tid` must be present, be a valid
 * UUID, and match `expectedTenantId` case-insensitively. `oid` must be a valid UUID.
 */
export function validateMicrosoftIdentityClaims(
    claims: RawMicrosoftIdTokenClaims | Record<string, unknown> | null | undefined,
    expectedTenantId: string,
): MicrosoftIdentityValidationResult {
    const normalizedExpectedTenant = expectedTenantId.trim().toLowerCase();
    if (
        DISALLOWED_TENANTS.has(normalizedExpectedTenant)
        || !uuidSchema.safeParse(normalizedExpectedTenant).success
    ) {
        return {
            ok: false,
            code: 'tenant_mismatch',
            message: MICROSOFT_AUTH_ERRORS.tenant_mismatch,
        };
    }

    if (!claims || typeof claims !== 'object') {
        return {
            ok: false,
            code: 'tenant_missing',
            message: MICROSOFT_AUTH_ERRORS.tenant_missing,
        };
    }

    const record = claims as Record<string, unknown>;
    const rawTid = typeof record.tid === 'string' ? record.tid.trim() : '';
    if (!rawTid) {
        return {
            ok: false,
            code: 'tenant_missing',
            message: MICROSOFT_AUTH_ERRORS.tenant_missing,
        };
    }

    const parsedTid = uuidSchema.safeParse(rawTid);
    if (!parsedTid.success || parsedTid.data.toLowerCase() !== normalizedExpectedTenant) {
        return {
            ok: false,
            code: 'tenant_mismatch',
            message: MICROSOFT_AUTH_ERRORS.tenant_mismatch,
        };
    }

    const rawOid = typeof record.oid === 'string' ? record.oid.trim() : '';
    const parsedOid = uuidSchema.safeParse(rawOid);
    if (!rawOid || !parsedOid.success) {
        return {
            ok: false,
            code: 'oid_missing',
            message: MICROSOFT_AUTH_ERRORS.oid_missing,
        };
    }

    const rawEmailSource = 'rawEmail' in record ? record.rawEmail : record.email;
    const rawEmail = typeof rawEmailSource === 'string' ? rawEmailSource.trim() : '';
    const email = rawEmail && emailSchema.safeParse(rawEmail).success ? rawEmail : null;

    const rawName = typeof record.name === 'string' ? record.name.trim() : '';
    const emailVerified = record.emailVerified === true;

    return {
        ok: true,
        identity: {
            tid: parsedTid.data.toLowerCase(),
            oid: parsedOid.data.toLowerCase(),
            email,
            name: rawName || 'Usuário Microsoft',
            emailVerified,
        },
    };
}

/**
 * Builds the Microsoft Entra ID v2.0 end-session URL scoped to the configured
 * tenant GUID (never `common`), redirecting back to the CRM login screen (FR-2).
 */
export function buildMicrosoftLogoutUrl(tenantId: string, postLogoutRedirectUri: string): string {
    const normalizedTenant = tenantId.trim().toLowerCase();
    if (
        DISALLOWED_TENANTS.has(normalizedTenant)
        || !uuidSchema.safeParse(normalizedTenant).success
    ) {
        throw new Error('MS_TENANT_ID inválido para logout Microsoft.');
    }

    let parsedRedirect: URL;
    try {
        parsedRedirect = new URL(postLogoutRedirectUri);
    } catch {
        throw new Error('URL de retorno de logout inválida.');
    }
    if (!['http:', 'https:'].includes(parsedRedirect.protocol)) {
        throw new Error('URL de retorno de logout deve usar HTTP/HTTPS.');
    }

    const logoutUrl = new URL(
        `https://login.microsoftonline.com/${normalizedTenant}/oauth2/v2.0/logout`,
    );
    logoutUrl.searchParams.set('post_logout_redirect_uri', parsedRedirect.toString());
    return logoutUrl.toString();
}
