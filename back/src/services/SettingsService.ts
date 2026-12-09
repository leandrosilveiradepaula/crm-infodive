import { createAdminClient } from '../lib/supabase/admin';
import type { OrgSettings } from '../contracts/settings';
import { isPipelineOrder, isPipelineRevision, parsePipelineOrderReceipt, samePipelineOrder, type PipelineOrderSnapshot } from '../contracts/pipeline-order';
import { CrmApiError } from '../contracts/api-rpc';
import { organizationLogoUploadInputSchema, organizationSettingsInputSchema } from '../contracts/organization';
import { withActor, type Actor } from '../db/actor';
import { canAccessPermission } from '../domain/permission-matrix';
import { findOrganization, updateOrganization } from '../repositories/organizations-repository';
import { createDatabaseStoredFilesStore } from '../repositories/stored-files-repository';
import { createS3StorageBucketRepository, type StorageBucketPort } from '../repositories/storage-bucket-repository';
import { createFileStorageService } from './FileStorageService';
import { organizationTeamMemberSchema } from '../contracts/user';
import { listProfiles } from '../repositories/profiles-repository';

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

    static async getPipelineStages(userId: string, organizationId: string): Promise<PipelineOrderSnapshot> {
        const { data, error } = await createAdminClient().rpc('crm_read_pipeline_order', { p_org: organizationId, p_actor: userId });
        if (error) throw new Error('Não foi possível consultar a configuração do funil.');
        return parsePipelineOrderReceipt(data);
    }

    static async savePipelineStages(userId: string, organizationId: string, order: unknown, revision: unknown) {
        if (!isPipelineOrder(order) || !isPipelineRevision(revision)) {
            return { success: false as const, error: 'Ordem ou versão do funil inválida.' };
        }
        try {
            const { data, error } = await createAdminClient().rpc('crm_save_pipeline_order', {
                p_org: organizationId, p_actor: userId, p_expected_revision: revision, p_order: order,
            });
            if (error) throw new Error(error.message === 'CRM_PIPELINE_CONFLICT'
                ? 'A configuração foi alterada. Recarregue antes de salvar.' : 'Não foi possível confirmar a gravação. Recarregue antes de tentar novamente.');
            const snapshot = parsePipelineOrderReceipt(data);
            if (!snapshot.revision || snapshot.revision === revision || !snapshot.canManage || !samePipelineOrder(snapshot.order, order)) {
                throw new Error('Gravação não confirmada. Recarregue antes de tentar novamente.');
            }
            return { success: true as const, data: snapshot };
        } catch (error) {
            return { success: false as const, error: error instanceof Error ? error.message : 'Gravação não confirmada.' };
        }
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

    async function getOrganizationTeam(actor: Actor) {
        if (!canAccessPermission(actor, 'settings:manage_users', { organizationId: actor.organizationId })) {
            throw new CrmApiError('CRM_FORBIDDEN');
        }
        return runWithActor(actor, async (tx) => (await listProfiles(tx)).map((profile) => organizationTeamMemberSchema.parse({
            id: profile.id, name: profile.name, email: profile.email, role: profile.role, roles: [profile.role],
            status: profile.status === 'archived' ? 'inactive' : 'active',
            lastLogin: profile.last_login_at?.toISOString() ?? null,
            avatar: profile.name.split(' ').map((name) => name[0]).join('').slice(0, 2).toUpperCase(),
        })));
    }

    return { getOrganization, saveOrganization, requestLogoUpload, confirmLogoUpload, getOrganizationLogo, getOrganizationTeam };
}
