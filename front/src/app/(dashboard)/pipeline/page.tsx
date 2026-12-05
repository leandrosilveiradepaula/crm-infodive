import { Suspense } from 'react';
import { getPipelineData } from '@crm/back/api/pipeline';
import { getPipelineStages } from '@crm/back/api/settings';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { PipelineClientPage } from './client-page';

export default async function PipelinePage() {
    const [{ deals, profile, distributors, allAccounts }, pipelineOrder] = await runWithNextContext(() =>
        Promise.all([
            getPipelineData(), getPipelineStages().catch(() => null),
        ]),
    );

    return (
        <Suspense fallback={<div className="text-white p-8">Carregando pipeline...</div>}>
            <PipelineClientPage
                initialDeals={deals}
                pipelineOrder={pipelineOrder}
                userProfile={profile}
                distributors={distributors || []}
                allAccounts={allAccounts || []}
            />
        </Suspense>
    );
}
