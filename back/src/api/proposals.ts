import {
    changeProposalStatusArgsSchema, deleteProposalArgsSchema, getProposalArgsSchema, listProposalsArgsSchema,
    proposalEditorArgsSchema, saveProposalArgsSchema, type ChangeProposalStatusInput, type SaveProposalInput,
} from '../contracts/proposal-document';
import { createProposalLinkArgsSchema, type CreateProposalLinkInput } from '../contracts/public-proposal';
import type { withActor, Actor } from '../db/actor';
import { requireRequestActor } from '../lib/request-actor';
import { createProposalService } from '../services/ProposalService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createProposalsApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createProposalService>; runWithActor?: typeof withActor } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createProposalService();
    return createDomainRpcHandler('proposals', {
        listProposals: declareRpcOperation({ kind: 'read', schema: listProposalsArgsSchema,
            handler: async (dealId) => service.list(await requestActor(), dealId) }),
        getProposal: declareRpcOperation({ kind: 'read', schema: getProposalArgsSchema,
            handler: async (...[id, version]) => service.get(await requestActor(), id, version) }),
        getProposalEditor: declareRpcOperation({ kind: 'read', schema: proposalEditorArgsSchema,
            handler: async (input) => service.editor(await requestActor(), input) }),
        saveProposal: declareRpcOperation({ kind: 'write', schema: saveProposalArgsSchema,
            handler: async (input: SaveProposalInput) => service.save(await requestActor(), input) }),
        changeProposalStatus: declareRpcOperation({ kind: 'write', schema: changeProposalStatusArgsSchema,
            handler: async (id: string, input: ChangeProposalStatusInput) => service.changeStatus(await requestActor(), id, input) }),
        createProposalLink: declareRpcOperation({ kind: 'write', schema: createProposalLinkArgsSchema,
            handler: async (id: string, input: CreateProposalLinkInput) => service.createLink(await requestActor(), id, input) }),
        deleteProposal: declareRpcOperation({ kind: 'write', schema: deleteProposalArgsSchema,
            handler: async (id: string, revision: number) => service.delete(await requestActor(), id, revision) }),
    }, { withActor: deps.runWithActor });
}
export const handleProposalsApi = createProposalsApi();
