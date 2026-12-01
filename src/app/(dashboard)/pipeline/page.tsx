import { Suspense } from 'react';
import { getPipelineData } from './actions';
import { getPipelineStages } from '../settings/actions';
import { PipelineClientPage } from './client-page';

export default async function PipelinePage() {
    const [{ deals, profile, distributors, allAccounts }, pipelineOrder] = await Promise.all([
        getPipelineData(), getPipelineStages().catch(() => null),
    ]);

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
