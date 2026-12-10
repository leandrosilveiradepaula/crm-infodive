import { ProposalEditorLoader } from '@/components/proposals/editor/ProposalEditorLoader';

interface PageProps {
    params: Promise<{ dealId: string }>;
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function ProposalEditorPage({ params, searchParams }: PageProps) {
    const { dealId } = await params;
    const { proposalId, version } = await searchParams;

    return (
        <ProposalEditorLoader
            key={`${dealId}:${proposalId ?? 'new'}:${version ?? 'current'}`}
            dealId={dealId}
            proposalId={typeof proposalId === 'string' ? proposalId : undefined}
            version={typeof version === 'string' ? Number(version) || undefined : undefined}
        />
    );
}
