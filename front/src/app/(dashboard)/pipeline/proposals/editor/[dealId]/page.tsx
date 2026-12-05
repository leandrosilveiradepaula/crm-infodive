import React from 'react';
import { fetchDealForEditor, fetchDistributorsForEditor } from '@crm/back/api/pipeline';
import { ProposalEditorClient } from '@/components/proposals/editor/ProposalEditorClient';
import { getProposals } from '@crm/back/api/proposals';
import { runWithNextContext } from '@/lib/next-request-adapter';

interface PageProps {
    params: Promise<{ dealId: string }>;
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function ProposalEditorPage({ params, searchParams }: PageProps) {
    const { dealId } = await params;
    const resolvedSearchParams = await searchParams;
    const sourceProposalId = resolvedSearchParams?.sourceProposalId as string | undefined;

    const { deal, distributors, proposals } = await runWithNextContext(async () => {
        const [dealData, distributorsData] = await Promise.all([
            fetchDealForEditor(dealId),
            fetchDistributorsForEditor(),
        ]);
        const proposalsData = await getProposals(dealId);
        return { deal: dealData, distributors: distributorsData, proposals: proposalsData };
    });

    let initialData = null;

    if (sourceProposalId) {
        const sourceProp = proposals.find(p => p.id === sourceProposalId);
        if (sourceProp && sourceProp.content) {
            initialData = sourceProp.content;
        }
    } else if (proposals.length > 0) {
        // If no specific source, load the latest one automatically
        const latestProp = proposals[0]; // Already sorted by created_at desc in fetchProposals
        if (latestProp.content) {
            initialData = latestProp.content;
        }
    }

    return (
        <ProposalEditorClient
            deal={deal}
            distributors={distributors}
            initialData={initialData}
        />
    );
}
