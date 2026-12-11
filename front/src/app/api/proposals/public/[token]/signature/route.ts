import { publicProposalApi } from '@crm/back/api/public-proposal';

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
    return publicProposalApi.sign(request, (await params).token);
}
