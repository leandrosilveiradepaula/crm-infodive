import type { Actor } from '../db/actor';
import { archiveTeamMemberArgsSchema, createTeamMemberArgsSchema, listTeamArgsSchema, updateTeamMemberArgsSchema,
    type TeamMemberFields, type UpdateTeamMemberInput, type ArchiveTeamMemberInput } from '../contracts/team';
import { requireRequestActor } from '../lib/request-actor';
import { createTeamService } from '../services/TeamService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

export function createTeamApi(deps: { requestActor?: () => Promise<Actor>; service?: ReturnType<typeof createTeamService> } = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createTeamService();
    return createDomainRpcHandler('team', {
        listMembers: declareRpcOperation({ kind: 'read', schema: listTeamArgsSchema,
            handler: async () => service.list(await requestActor()) }),
        createMember: declareRpcOperation({ kind: 'write', schema: createTeamMemberArgsSchema,
            handler: async (input: TeamMemberFields) => service.create(await requestActor(), input) }),
        updateMember: declareRpcOperation({ kind: 'write', schema: updateTeamMemberArgsSchema,
            handler: async (input: UpdateTeamMemberInput) => service.update(await requestActor(), input) }),
        archiveMember: declareRpcOperation({ kind: 'write', schema: archiveTeamMemberArgsSchema,
            handler: async (input: ArchiveTeamMemberInput) => service.archive(await requestActor(), input) }),
    });
}

export const handleTeamApi = createTeamApi();
