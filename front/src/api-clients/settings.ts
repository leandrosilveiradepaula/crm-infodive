import type { OrgSettings } from '@crm/back/contracts/settings';
import type { PipelineOrderSnapshot } from '@crm/back/contracts/pipeline-order';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/settings';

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
    settings: OrgSettings,
): Promise<{ success: boolean; error?: string }> {
    return callDomainApi(ENDPOINT, 'saveOrgSettings', [settings]);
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
