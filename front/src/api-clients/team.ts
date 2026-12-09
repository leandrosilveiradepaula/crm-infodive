import type { TeamMember, TeamMemberFields, UpdateTeamMemberInput, ArchiveTeamMemberInput } from '@crm/back/contracts/team';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/team';
export const getTeamMembers = () => callDomainApi<TeamMember[]>(ENDPOINT, 'listMembers');
export const createTeamMember = (input: TeamMemberFields) => callDomainApi<TeamMember>(ENDPOINT, 'createMember', [input]);
export const updateTeamMember = (input: UpdateTeamMemberInput) => callDomainApi<TeamMember>(ENDPOINT, 'updateMember', [input]);
export const archiveTeamMember = (input: ArchiveTeamMemberInput) => callDomainApi<{ member: TeamMember }>(ENDPOINT, 'archiveMember', [input]);
