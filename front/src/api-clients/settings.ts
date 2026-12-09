import type { OrgSettings } from '@crm/back/contracts/settings';
import type { PipelineOrderSnapshot } from '@crm/back/contracts/pipeline-order';
import type { UserProfile } from '@crm/back/contracts/user';
import type { Organization, OrganizationSettingsInput } from '@crm/back/contracts/organization';
import type { PresignedDownloadGrant, PresignedUploadGrant, StoredFileRecord } from '@crm/back/contracts/stored-file';
import { callDomainApi, RpcClientError } from './rpc-client';

const ENDPOINT = '/api/crm/settings';

export interface AuditLog {
    id: string;
    user: string;
    action: string;
    details: string;
    category: 'auth' | 'system' | 'security' | 'lead' | 'deal';
    timestamp: string;
    ip: string;
}

export interface UpdateUserProfileInput {
    name?: string;
    full_name?: string;
    phone?: string;
    email?: string;
    role?: string;
    roles?: string[];
}

export type GetUsersResult =
    | { success: true; data: UserProfile[]; users: UserProfile[]; error: null }
    | { success: false; data: UserProfile[]; users: UserProfile[]; error: string };

export async function getUsers(): Promise<GetUsersResult> {
    return callDomainApi<GetUsersResult>(ENDPOINT, 'getUsers', []);
}

export async function getUserProfiles(): Promise<
    { success: true; data: UserProfile[] } | { success: false; error: string }
> {
    return callDomainApi(ENDPOINT, 'getUserProfiles', []);
}

export async function updateUserRole(
    userId: string,
    role: string,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateUserRole', [userId, role]);
}

export async function archiveUserAction(
    userId: string,
    newOwnerId?: string,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'archiveUserAction', [userId, newOwnerId]);
}

export async function updateUserProfile(
    userId: string,
    updates: UpdateUserProfileInput,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateUserProfile', [userId, updates]);
}

export async function updateUserAction(
    updateId: string,
    updates: Partial<UserProfile>,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateUserAction', [updateId, updates]);
}

export async function createInvitationAction(
    email: string,
    role: string,
): Promise<{ success: boolean; inviteId?: string; error?: string }> {
    return callDomainApi(ENDPOINT, 'createInvitationAction', [email, role]);
}

export async function updateMyProfile(data: {
    full_name?: string;
    phone?: string;
}): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'updateMyProfile', [data]);
}

export async function getOrgSettings(): Promise<OrgSettings> {
    return callDomainApi<OrgSettings>(ENDPOINT, 'getOrgSettings', []);
}

export async function saveOrgSettings(
    settings: OrganizationSettingsInput,
): Promise<Organization> {
    return callDomainApi(ENDPOINT, 'saveOrgSettings', [settings]);
}

export function getOrganization(): Promise<Organization> {
    return callDomainApi(ENDPOINT, 'getOrganization', []);
}

export function getOrganizationLogo(): Promise<PresignedDownloadGrant | null> {
    return callDomainApi(ENDPOINT, 'getOrganizationLogo', []);
}

export async function uploadOrganizationLogo(file: File): Promise<StoredFileRecord> {
    const grant = await callDomainApi<PresignedUploadGrant>(ENDPOINT, 'requestLogoUpload', [{
        file_name: file.name, content_type: file.type, size_bytes: file.size,
    }]);
    let response: Response;
    try {
        // The browser supplies Content-Length from the File body; browser fetch forbids setting it explicitly.
        response = await fetch(grant.upload_url, {
            method: grant.method, headers: { 'Content-Type': grant.required_headers['content-type'] }, body: file,
        });
    } catch {
        throw new RpcClientError('CRM_INTERNAL', 'Não foi possível enviar o logo. Tente novamente.');
    }
    if (!response.ok) throw new RpcClientError('CRM_INTERNAL', 'Não foi possível enviar o logo. Tente novamente.');
    return callDomainApi(ENDPOINT, 'confirmLogoUpload', [{ file_id: grant.file.id }]);
}

export async function getPipelineStages(): Promise<PipelineOrderSnapshot> {
    return callDomainApi<PipelineOrderSnapshot>(ENDPOINT, 'getPipelineStages', []);
}

export async function savePipelineStages(
    order: unknown,
    revision: unknown = null,
): Promise<
    { success: true; data: PipelineOrderSnapshot } | { success: false; error: string }
> {
    return callDomainApi(ENDPOINT, 'savePipelineStages', [order, revision]);
}

export async function getAuditLogs(): Promise<AuditLog[]> {
    return callDomainApi<AuditLog[]>(ENDPOINT, 'getAuditLogs', []);
}

export async function createAuditLog(
    log: Omit<AuditLog, 'id' | 'timestamp'>,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'createAuditLog', [log]);
}
