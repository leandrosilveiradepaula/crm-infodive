import { createAdminClient } from '../lib/supabase/admin';
import type { OrgSettings } from '../contracts/settings';
import { CrmApiError } from '../contracts/api-rpc';
import { organizationLogoUploadInputSchema, organizationSettingsInputSchema, saleCancellationSettingSchema } from '../contracts/organization';
import { withActor, type Actor } from '../db/actor';
import { canAccessPermission } from '../domain/permission-matrix';
import { findOrganization, setSaleCancellationEnabled, updateOrganization } from '../repositories/organizations-repository';
import { createDatabaseStoredFilesStore } from '../repositories/stored-files-repository';
import { createS3StorageBucketRepository, type StorageBucketPort } from '../repositories/storage-bucket-repository';
import { createFileStorageService } from './FileStorageService';

export type { OrgSettings };

export class SettingsService {
    static async getOrgSettings(organizationId: string): Promise<OrgSettings> {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'organization')
            .eq('organization_id', organizationId)
            .maybeSingle();

        if (error || !data) return { name: '', support_email: '' };
        return (data.value ?? { name: '', support_email: '' }) as unknown as OrgSettings;
    }
}

/** New-DB settings. Legacy reads above remain for domains awaiting their own port. */
export function createOrganizationSettingsService(deps: {
    runWithActor?: typeof withActor;
    bucket?: StorageBucketPort;
} = {}) {
    const runWithActor = deps.runWithActor ?? withActor;
    let files: ReturnType<typeof createFileStorageService<Actor>> | undefined;

    function authorize(actor: Actor): void {
        if (!canAccessPermission(actor, 'settings:manage_organization', { organizationId: actor.organizationId })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
    }

    function fileService() {
        return files ??= createFileStorageService<Actor>({
            bucket: deps.bucket ?? createS3StorageBucketRepository(),
            store: createDatabaseStoredFilesStore(runWithActor),
            resolveParent: async (actor, entityType, entityId) => {
                if (entityType !== 'organization' || entityId !== actor.organizationId) return null;
                const organization = await runWithActor(actor, findOrganization);
                return { organizationId: organization.id };
            },
        });
    }

    async function getOrganization(actor: Actor) {
        authorize(actor);
        return runWithActor(actor, findOrganization);
    }

    async function saveOrganization(actor: Actor, rawInput: unknown) {
        authorize(actor);
        const parsed = organizationSettingsInputSchema.safeParse(rawInput);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        return runWithActor(actor, (tx) => updateOrganization(tx, parsed.data));
    }

    async function setSaleCancellation(actor: Actor, rawInput: unknown) {
        authorize(actor);
        if (actor.role !== 'admin') throw new CrmApiError('CRM_FORBIDDEN', 'Só o Admin liga ou desliga o cancelamento de venda.');
        const parsed = saleCancellationSettingSchema.safeParse(rawInput);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        return runWithActor(actor, (tx) => setSaleCancellationEnabled(tx, parsed.data.enabled));
    }

    async function requestLogoUpload(actor: Actor, rawInput: unknown) {
        authorize(actor);
        const parsed = organizationLogoUploadInputSchema.safeParse(rawInput);
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION', parsed.error.issues[0]?.message);
        return fileService().authorizeUpload(actor, {
            ...parsed.data, entity_type: 'organization', entity_id: actor.organizationId, category: 'logo',
        });
    }

    async function confirmLogoUpload(actor: Actor, rawInput: unknown) {
        authorize(actor);
        return fileService().confirmUpload(actor, rawInput, {
            authorize: (_actor, _action, file) => !file || file.category === 'logo',
        });
    }

    async function getOrganizationLogo(actor: Actor) {
        const organization = await getOrganization(actor);
        if (!organization.logo_file_id) return null;
        return fileService().authorizeDownload(actor, { file_id: organization.logo_file_id });
    }

    return { getOrganization, saveOrganization, setSaleCancellation, requestLogoUpload, confirmLogoUpload, getOrganizationLogo };
}
