import { createAdminClient } from '../lib/supabase/admin';
import { CustomerAsset } from '../contracts/postSales';
import { logOperationalError } from '../lib/operational-telemetry';

export class AssetService {
    static async getAssets(userId: string, organizationId: string, accountId?: string): Promise<CustomerAsset[]> {
        const supabase = createAdminClient();
        let query = supabase
            .from('customer_assets')
            .select(`
                *,
                service_contract:service_contracts(title, status, end_date),
                account:accounts(name)
            `)
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false });

        if (accountId) {
            query = query.eq('account_id', accountId);
        }

        const { data, error } = await query;
        if (error) {
            logOperationalError('service.asset.fetch', error);
            throw new Error('Falha ao carregar ativos.');
        }

        if (!Array.isArray(data) || data.some(row=>row.organization_id!==organizationId)) throw new Error('Consulta de pós-venda não confirmada.');
        return data as CustomerAsset[];
    }

    static async getAssetById(userId: string, organizationId: string, assetId: string): Promise<CustomerAsset | null> {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('customer_assets')
            .select('*, service_contract:service_contracts(title, status)')
            .eq('id', assetId)
            .eq('organization_id', organizationId)
            .single();

        if (error) return null;
        return data as CustomerAsset;
    }

    static async createAsset(userId: string, organizationId: string, payload: Partial<CustomerAsset>): Promise<CustomerAsset> {
        const supabase = createAdminClient();
        if (!payload.account_id || !payload.manufacturer || !payload.name_model) {
            throw new Error('Campos obrigatórios do ativo não informados.');
        }

        // Whitelist fields
        const safePayload = {
            organization_id: organizationId,
            account_id: payload.account_id,
            service_contract_id: payload.service_contract_id || null,
            type: payload.type || 'hardware',
            manufacturer: payload.manufacturer,
            name_model: payload.name_model,
            serial_number_or_key: payload.serial_number_or_key || null,
            purchase_date: payload.purchase_date || null,
            warranty_expires_at: payload.warranty_expires_at || null,
            status: payload.status || 'active',
            created_by: userId
        };

        const { data, error } = await supabase
            .from('customer_assets')
            .insert([safePayload])
            .select()
            .single();

        if (error) {
            logOperationalError('service.asset.create', error);
            throw new Error('Não foi possível salvar o ativo.');
        }

        return data as CustomerAsset;
    }

    static async updateAsset(userId: string, organizationId: string, assetId: string, updates: Partial<CustomerAsset>): Promise<CustomerAsset> {
        const supabase = createAdminClient();

        // Whitelist updates
        const allowedColumns = [
            'service_contract_id', 'type', 'manufacturer', 'name_model', 
            'serial_number_or_key', 'purchase_date', 'warranty_expires_at', 'status'
        ];

        const safeUpdates = Object.entries(updates).reduce<Record<string, unknown>>((acc, [key, value]) => {
            if (allowedColumns.includes(key)) {
                acc[key] = value === '' ? null : value;
            }
            return acc;
        }, {});

        const { data, error } = await supabase
            .from('customer_assets')
            .update(safeUpdates)
            .eq('id', assetId)
            .eq('organization_id', organizationId)
            .select()
            .single();

        if (error) {
            logOperationalError('service.asset.update', error);
            throw new Error('Não foi possível atualizar o ativo.');
        }

        return data as CustomerAsset;
    }

    static async deleteAsset(userId: string, organizationId: string, assetId: string): Promise<boolean> {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('customer_assets')
            .delete()
            .eq('id', assetId)
            .eq('organization_id', organizationId)
            .select('id').maybeSingle();

        if (error || data?.id !== assetId) {
            logOperationalError('service.asset.delete', error);
            throw new Error('Falha ao excluir ativo.');
        }

        return true;
    }
}
