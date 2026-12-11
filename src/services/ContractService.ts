import { createAdminClient } from '../lib/supabase/admin';
import type { Contract } from '../types/contract';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

export class ContractServiceError extends Error {}
/** Only confirmed input/scope denials map to an unavailable record (404). */
export class ContractNotFoundError extends ContractServiceError {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH = /^[a-f0-9]{64}$/;
function isUuid(value: unknown): value is string {
    return typeof value === 'string' && UUID.test(value);
}
function mapContract(row: any, organizationId: string, detail: boolean): Contract {
    // PostgreSQL projects UUIDs in canonical lowercase regardless of input case.
    if (isUuid(organizationId)) organizationId = organizationId.toLowerCase();
    if (!row || row.organization_id !== organizationId || !isUuid(row.id)
        || typeof row.title !== 'string' || typeof row.company_name !== 'string'
        || !['draft','sent','viewed','signed','declined'].includes(row.status)
        || !['service','nda','sales'].includes(row.type)
        || (row.value !== null && (typeof row.value !== 'number' || !Number.isFinite(row.value)))
        || (detail && (typeof row.version_token !== 'string' || !HASH.test(row.version_token)))) {
        throw new ContractServiceError('Resposta de contrato inválida.');
    }
    const a = row.acceptance;
    if (a && (typeof a.actor_name !== 'string' || typeof a.actor_role !== 'string'
        || typeof a.accepted_at !== 'string' || typeof a.document_hash !== 'string' || !HASH.test(a.document_hash)
        || typeof a.matches_document !== 'boolean')) throw new ContractServiceError('Comprovante de aceite inválido.');
    return {
        id: row.id, title: row.title, company: row.company_name, value: row.value ?? 0,
        status: row.status, type: row.type, createdAt: row.created_at ?? '', updatedAt: row.updated_at ?? '',
        dealId: row.deal_id ?? null, proposalId: row.proposal_id ?? null,
        signerName: row.signer_name, signerRole: row.signer_role, content_json: row.content_json,
        documentAvailable: row.document_available === true, versionToken: row.version_token,
        acceptance: a ? {actorName:a.actor_name,actorRole:a.actor_role,acceptedAt:a.accepted_at,
            documentHash:a.document_hash,matchesDocument:a.matches_document} : null,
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
        throw new ContractServiceError('A situação e os vínculos do contrato não podem ser alterados por este formulário.');
    return payload;
}

// The RPC trims only ASCII spaces with PostgreSQL btrim(text).
function persistedText(value: string) { return value.replace(/^ +| +(?![\s\S])/g, ''); }
// PostgREST sends the JavaScript number as decimal JSON; NUMERIC(15,2)
// rounds that decimal at the third place, away from zero on a tie.
function persistedAmount(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) >= 1e13) return null;
    const [coefficient, exponent = '0'] = Math.abs(value).toString().split('e');
    const [whole, fraction = ''] = coefficient.split('.');
    const digits = whole + fraction;
    const shift = Number(exponent) + 2 - fraction.length;
    let cents: number;
    if (shift >= 0) {
        cents = Number(digits + '0'.repeat(shift));
    } else {
        const cut = digits.length + shift;
        cents = cut > 0 ? Number(digits.slice(0, cut)) : 0;
        if (cut >= 0 && Number(digits[cut]) >= 5) cents++;
    }
    return (value < 0 ? -cents : cents) / 100;
}
function matchesDraft(contract: Contract, input: Partial<Contract>, create: boolean) {
    if (input.title !== undefined && (typeof input.title !== 'string' || contract.title !== persistedText(input.title))) return false;
    if (input.type !== undefined && contract.type !== input.type) return false;
    // Linked creates take company and amount from the deal, not the submitted fields.
    if (!(create && input.dealId) && input.company !== undefined &&
        (typeof input.company !== 'string' || contract.company !== persistedText(input.company))) return false;
    if (!(create && input.dealId) && input.value !== undefined &&
        contract.value !== persistedAmount(input.value)) return false;
    if (create) {
        for (const key of ['dealId', 'proposalId'] as const) {
            const expected = input[key];
            if (expected !== undefined && contract[key] !== (typeof expected === 'string' ? expected.toLowerCase() : expected)) return false;
        }
    }
    return input.content_json === undefined || contract.content_json?.text === (input.content_json.text ?? '');
}

export class ContractService {
    static async getWorkspace(userId: string, organizationId: string) {
        const { data, error } = await createAdminClient().rpc('crm_read_contracts',
            {p_org:organizationId,p_actor:userId,p_id:null});
        if (error || data?.success !== true || !Array.isArray(data.contracts)
            || data.count !== data.contracts.length || typeof data.can_create_standalone !== 'boolean') {
            throw new ContractServiceError(commercialRpcError(error, 'Não foi possível carregar os contratos.'));
        }
        const contracts = data.contracts.map((row: unknown)=>mapContract(row,organizationId,false)) as Contract[];
        if (new Set(contracts.map(c=>c.id)).size!==contracts.length) throw new ContractServiceError('Lista de contratos inconsistente.');
        return {contracts,canCreateStandalone:data.can_create_standalone as boolean};
    }

    static async getContract(userId: string, organizationId: string, id: string) {
        if (!isUuid(id)) throw new ContractNotFoundError('Contrato inválido.');
        const canonicalId = id.toLowerCase();
        const { data, error } = await createAdminClient().rpc('crm_read_contracts',
            {p_org:organizationId,p_actor:userId,p_id:canonicalId});
        if (error) {
            if (error.message === 'CRM_CONTRACT_DENIED' || error.message === 'CRM_ACTOR_DENIED') {
                throw new ContractNotFoundError(commercialRpcError(error,'Contrato não encontrado ou acesso negado.'));
            }
            throw new ContractServiceError('Não foi possível abrir o contrato.');
        }
        if (data?.success!==true || data.contract?.id!==canonicalId) {
            throw new ContractServiceError('Resposta de contrato inválida.');
        }
        return mapContract(data.contract,organizationId,true);
    }

    private static async mutate(userId:string, organizationId:string, mode:'create'|'update'|'delete'|'accept',
        id:string|null, version:string|null, payload:Record<string,unknown>) {
        if (mode!=='create' && (!id || !isUuid(id) || typeof version !== 'string' || !HASH.test(version)))
            throw new ContractServiceError('Abra a versão atual do contrato antes de continuar.');
        const canonicalId = id?.toLowerCase() ?? null;
        const {data,error}=await createAdminClient().rpc('crm_mutate_contract_atomic',
            {p_org:organizationId,p_actor:userId,p_mode:mode,p_id:canonicalId,p_version:version,p_fields:payload});
        if(error || data?.success!==true || !isUuid(data.id) || (canonicalId && data.id !== canonicalId))
            throw new ContractServiceError(commercialRpcError(error,'Gravação do contrato não confirmada.'));
        if(mode==='delete') return {id:data.id as string};
        if(data.contract?.id!==data.id ||
            ((mode==='create' || mode==='update') && data.contract.value == null))
            throw new ContractServiceError('Resposta de contrato inválida.');
        return {id:data.id as string,contract:mapContract(data.contract,organizationId,true)};
    }
    static async createContract(userId:string,organizationId:string,contract:Partial<Contract>) {
        const receipt=await this.mutate(userId,organizationId,'create',null,null,fields(contract,true));
        if(!receipt.contract || receipt.contract.status!=='draft' || !matchesDraft(receipt.contract,contract,true))
            throw new ContractServiceError('Criação do rascunho não confirmada.');
        return receipt.contract;
    }
    static async updateContract(userId:string,organizationId:string,id:string,version:string,updates:Partial<Contract>) {
        const receipt=await this.mutate(userId,organizationId,'update',id,version,fields(updates,false));
        if(!receipt.contract || receipt.contract.status!=='draft' || !matchesDraft(receipt.contract,updates,false))
            throw new ContractServiceError('Atualização do rascunho não confirmada.');
        return receipt.contract;
    }
    static async deleteContract(userId:string,organizationId:string,id:string,version:string) {
        await this.mutate(userId,organizationId,'delete',id,version,{});
        return true;
    }
    static async acceptContract(userId:string,organizationId:string,id:string,version:string,confirmed:boolean) {
        if(confirmed!==true) throw new ContractServiceError('Confirme expressamente o aceite interno.');
        const receipt=await this.mutate(userId,organizationId,'accept',id,version,{confirmed:true});
        if(!receipt.contract || receipt.contract.status!=='signed' || !receipt.contract.acceptance?.matchesDocument)
            throw new ContractServiceError('Aceite interno não confirmado.');
        return receipt.contract;
    }
}
