import { createAdminClient } from '@/lib/supabase/admin';
import { type Product } from '@/types/product';
import { validateProductMutation } from '../lib/product-mutation-validation';
import { requireCompleteCommercialRows } from '../lib/commercial-read-scope';

export class ProductService {
    static async getProducts(userId: string, organizationId: string): Promise<Product[]> {
        const supabase = createAdminClient();
        const { data, count, error } = await supabase
            .from('products')
            .select('*',{count:'exact'})
            .eq('organization_id', organizationId)
            .order('name').order('id').limit(1000);
        const rows=requireCompleteCommercialRows(data as Product[] | null,count,error);
        if(rows.some(row=>row.organization_id!==organizationId||typeof row.id!=='string')||new Set(rows.map(row=>row.id)).size!==rows.length)
            throw Error('Catálogo indisponível.');
        return rows;
    }

    static async createProduct(userId: string, organizationId: string, product: Partial<Product>) {
        const payload=validateProductMutation(product,true);
        if(!payload)return {success:false,error:'Campos do produto inválidos.'};
        const supabase = createAdminClient();
        try {
            const { data, error } = await supabase
                .from('products')
                .insert([{...payload,organization_id:organizationId}])
                .select()
                .single();

            if (error) throw error;
            if(!data||typeof data.id!=='string'||data.organization_id!==organizationId)throw Error('Gravação não confirmada.');
            return { success: true, data };
        } catch (error: any) {
            const err = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; message?: unknown };
            console.error('[ProductService] product creation failed');
            if (err.code === '23505' || (typeof err.message === 'string' && err.message.includes('products_sku_key'))) {
                return { success: false, error: 'Este SKU já está cadastrado.' };
            }
            return { success: false, error: 'Não foi possível salvar o produto.' };
        }
    }

    static async updateProduct(userId: string, id: string, organizationId: string, updates: Partial<Product>) {
        const payload=validateProductMutation(updates,false);
        if(!payload)return {success:false,error:'Campos do produto inválidos.'};
        const supabase = createAdminClient();
        try {
            const { data,error } = await supabase
                .from('products')
                .update(payload)
                .eq('id', id)
                .eq('organization_id', organizationId)
                .select('id,organization_id').maybeSingle();
            if (error) throw error;
            if(!data||data.id!==id||data.organization_id!==organizationId)throw Error('Gravação não confirmada.');

            return { success: true };
        } catch (error: unknown) {
            const err = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; message?: unknown };
            console.error('[ProductService] product update failed');
            if (err.code === '23505' || (typeof err.message === 'string' && err.message.includes('products_sku_key'))) {
                return { success: false, error: 'Este SKU já está cadastrado.' };
            }
            return { success: false, error: 'Não foi possível atualizar o produto.' };
        }
    }

    static async deleteProduct(userId: string, id: string, organizationId: string) {
        const supabase = createAdminClient();

        try {
            const { data,error } = await supabase
                .from('products')
                .delete()
                .eq('id', id)
                .eq('organization_id', organizationId)
                .select('id,organization_id').maybeSingle();
            if (error) throw error;
            if(!data||data.id!==id||data.organization_id!==organizationId)throw Error('Exclusão não confirmada.');

            return { success: true };
        } catch {
            console.error('[ProductService] product deletion failed');
            return { success: false, error: 'Não foi possível excluir o produto.' };
        }
    }

    static async duplicateProduct(userId: string, organizationId: string, id: string) {
        const supabase = createAdminClient();

        try {
            const { data: original, error: fetchError } = await supabase
                .from('products')
                .select('*')
                .eq('id', id)
                .eq('organization_id', organizationId)
                .single();

            if (fetchError) throw fetchError;
            if (!original||original.id!==id||original.organization_id!==organizationId) throw new Error('Produto não encontrado');

            const newSku = `${original.sku}-COPY-${Date.now().toString().slice(-4)}`;
            const newProduct = {
                organization_id: organizationId,
                name: `${original.name} (Cópia)`,
                category: original.category,
                subcategory: original.subcategory,
                brand: original.brand,
                description: original.description,
                sku: newSku,
                icon: original.icon,
                price: original.price,
                cost: original.cost,
                show_sku_on_proposal: original.show_sku_on_proposal
            };

            const { data, error: insertError } = await supabase
                .from('products')
                .insert([newProduct])
                .select()
                .single();

            if (insertError) throw insertError;
            if(!data||typeof data.id!=='string'||data.organization_id!==organizationId)throw Error('Gravação não confirmada.');

            return { success: true, data };
        } catch (error: unknown) {
            const err = (typeof error === 'object' && error !== null ? error : {}) as { code?: unknown; message?: unknown };
            console.error('[ProductService] product duplication failed');
            if (err.code === '23505' || (typeof err.message === 'string' && err.message.includes('products_sku_key'))) {
                return { success: false, error: 'Erro ao gerar SKU único para a cópia. Tente novamente.' };
            }
            return { success: false, error: 'Não foi possível duplicar o produto.' };
        }
    }
}
