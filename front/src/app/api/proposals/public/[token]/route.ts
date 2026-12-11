import { publicProposalApi } from '@crm/back/api/public-proposal';

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
    return publicProposalApi.read((await params).token);
}
