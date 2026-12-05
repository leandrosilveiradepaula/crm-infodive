import { createAdminClient } from '../lib/supabase/admin';
import type { Contract } from '../contracts/contract';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}
function mapContract(raw: unknown, organizationId: string, detail: boolean): Contract {
    const row = asRecord(raw);
    if (!row || row.organization_id !== organizationId || typeof row.id !== 'string' || !UUID.test(row.id)
        || typeof row.title !== 'string' || typeof row.company_name !== 'string'
        || (row.status !== 'draft' && row.status !== 'sent' && row.status !== 'viewed' && row.status !== 'signed' && row.status !== 'declined')
        || (row.type !== 'service' && row.type !== 'nda' && row.type !== 'sales')
        || !Number.isFinite(Number(row.value ?? 0))
        || (detail && (typeof row.version_token !== 'string' || !HASH.test(row.version_token)))) {
        throw new Error('Resposta de contrato inválida.');
    }
    const a = row.acceptance != null ? asRecord(row.acceptance) : null;
    if (row.acceptance != null && (!a || typeof a.actor_name !== 'string' || typeof a.actor_role !== 'string'
        || typeof a.accepted_at !== 'string' || typeof a.document_hash !== 'string' || !HASH.test(a.document_hash)
        || typeof a.matches_document !== 'boolean')) throw new Error('Comprovante de aceite inválido.');
    return {
        id: row.id, title: row.title, company: row.company_name, value: Number(row.value ?? 0),
        status: row.status, type: row.type,
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
        updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
        dealId: typeof row.deal_id === 'string' ? row.deal_id : null,
        proposalId: typeof row.proposal_id === 'string' ? row.proposal_id : null,
        signerName: typeof row.signer_name === 'string' ? row.signer_name : undefined,
        signerRole: typeof row.signer_role === 'string' ? row.signer_role : undefined,
        content_json: asRecord(row.content_json) as Contract['content_json'] | undefined,
        documentAvailable: row.document_available === true,
        versionToken: typeof row.version_token === 'string' ? row.version_token : undefined,
        acceptance: a ? {
            actorName: a.actor_name as string,
            actorRole: a.actor_role as string,
            acceptedAt: a.accepted_at as string,
            documentHash: a.document_hash as string,
            matchesDocument: a.matches_document as boolean,
        } : null,
    };
}
function fields(input: Partial<Contract>, create: boolean) {
    const payload: Record<string, unknown> = {};
    if (input.title !== undefined) payload.title = input.title;
    if (input.company !== undefined) payload.company_name = input.company;
    if (input.value !== undefined) payload.value = input.value;
    if (input.type !== undefined) payload.type = input.type;
    if (input.content_json !== undefined) payload.content_json = {text:input.content_json.text ?? ''};
    if (create && input.dealId !== undefined) payload.deal_id = input.dealId;
    if (create && input.proposalId !== undefined) payload.proposal_id = input.proposalId;
    if ((!create && (input.dealId !== undefined || input.proposalId !== undefined)) ||
        (input.status !== undefined && input.status !== 'draft') || input.signerName !== undefined || input.signerRole !== undefined)
        throw new Error('A situação e os vínculos do contrato não podem ser alterados por este formulário.');
    return payload;
}

export class ContractService {
    static async getWorkspace(userId: string, organizationId: string) {
        const { data, error } = await createAdminClient().rpc('crm_read_contracts',
            {p_org:organizationId,p_actor:userId,p_id:null});
        if (error || data?.success !== true || !Array.isArray(data.contracts)
            || data.count !== data.contracts.length || typeof data.can_create_standalone !== 'boolean') {
            throw new Error(commercialRpcError(error, 'Não foi possível carregar os contratos.'));
        }
        const contracts = data.contracts.map((row: unknown)=>mapContract(row,organizationId,false)) as Contract[];
        if (new Set(contracts.map(c=>c.id)).size!==contracts.length) throw new Error('Lista de contratos inconsistente.');
        return {contracts,canCreateStandalone:data.can_create_standalone as boolean};
    }

    static async getContract(userId: string, organizationId: string, id: string) {
        if (!UUID.test(id)) throw new Error('Contrato inválido.');
        const { data, error } = await createAdminClient().rpc('crm_read_contracts',
            {p_org:organizationId,p_actor:userId,p_id:id});
        const contractRow = asRecord(data?.contract);
        if (error || data?.success!==true || contractRow?.id!==id) {
            throw new Error(commercialRpcError(error,'Contrato não encontrado ou acesso negado.'));
        }
        return mapContract(contractRow,organizationId,true);
    }

    private static async mutate(userId:string, organizationId:string, mode:'create'|'update'|'delete'|'accept',
        id:string|null, version:string|null, payload:Record<string,unknown>) {
        if (mode!=='create' && (!id || !UUID.test(id) || !version || !HASH.test(version)))
            throw new Error('Abra a versão atual do contrato antes de continuar.');
        const {data,error}=await createAdminClient().rpc('crm_mutate_contract_atomic',
            {p_org:organizationId,p_actor:userId,p_mode:mode,p_id:id,p_version:version,p_fields:payload});
        if(error || data?.success!==true || typeof data.id!=='string' || !UUID.test(data.id) || (id&&data.id!==id))
            throw new Error(commercialRpcError(error,'Gravação do contrato não confirmada.'));
        if(mode==='delete') return {id:data.id};
        const contractRow = asRecord(data.contract);
        if(contractRow?.id!==data.id) throw new Error('Resposta de contrato inválida.');
        return {id:data.id,contract:mapContract(contractRow,organizationId,true)};
    }
    static async createContract(userId:string,organizationId:string,contract:Partial<Contract>) {
        const receipt=await this.mutate(userId,organizationId,'create',null,null,fields(contract,true));
        if(!receipt.contract || receipt.contract.status!=='draft' ||
            (contract.content_json!==undefined && receipt.contract.content_json?.text!==(contract.content_json.text??'')))
            throw new Error('Criação do rascunho não confirmada.');
        return receipt.contract;
    }
    static async updateContract(userId:string,organizationId:string,id:string,version:string,updates:Partial<Contract>) {
        const receipt=await this.mutate(userId,organizationId,'update',id,version,fields(updates,false));
        if(!receipt.contract || receipt.contract.status!=='draft' ||
            (updates.content_json!==undefined && receipt.contract.content_json?.text!==(updates.content_json.text??'')))
            throw new Error('Atualização do rascunho não confirmada.');
        return receipt.contract;
    }
    static async deleteContract(userId:string,organizationId:string,id:string,version:string) {
        await this.mutate(userId,organizationId,'delete',id,version,{});
        return true;
    }
    static async acceptContract(userId:string,organizationId:string,id:string,version:string,confirmed:boolean) {
        if(confirmed!==true) throw new Error('Confirme expressamente o aceite interno.');
        const receipt=await this.mutate(userId,organizationId,'accept',id,version,{confirmed:true});
        if(!receipt.contract || receipt.contract.status!=='signed' || !receipt.contract.acceptance?.matchesDocument)
            throw new Error('Aceite interno não confirmado.');
        return receipt.contract;
    }
}
