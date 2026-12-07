import { createAdminClient } from '../lib/supabase/admin';
import type { OrgSettings } from '../contracts/settings';
import type { Database } from '../contracts/database';
import { isPipelineOrder, isPipelineRevision, parsePipelineOrderReceipt, samePipelineOrder, type PipelineOrderSnapshot } from '../contracts/pipeline-order';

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

    static async saveOrgSettings(organizationId: string, settings: OrgSettings) {
        try {
            const { data, error } = await createAdminClient().from('app_settings').upsert({
                key: 'organization', value: settings as unknown as Database['public']['Tables']['app_settings']['Insert']['value'], organization_id: organizationId,
                updated_at: new Date().toISOString(),
            }, { onConflict: 'organization_id,key' }).select('id,organization_id,key').maybeSingle();
            if (error || typeof data?.id !== 'string' || !data.id || data.organization_id !== organizationId || data.key !== 'organization') {
                return { success: false, error: 'Gravação das configurações não confirmada.' };
            }
            return { success: true };
        } catch {
            return { success: false, error: 'Gravação das configurações não confirmada.' };
        }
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
