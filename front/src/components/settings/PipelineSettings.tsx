'use client';

import { useEffect, useState } from 'react';
import type { OpportunityStageDefinition } from '@crm/back/contracts/opportunity';
import { getOpportunityStages } from '@/api-clients/opportunities';
import { WorkspaceFrame, WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';

export function PipelineSettings() {
    const [stages, setStages] = useState<OpportunityStageDefinition[]>([]);
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;
        void getOpportunityStages().then((result) => { if (active) setStages(result); })
            .catch(() => { if (active) setError('Não foi possível consultar as etapas do funil.'); });
        return () => { active = false; };
    }, []);
    return <WorkspaceFrame className="ds-settings-form">
        <WorkspacePanelHeader title="Etapas do funil" description="As etapas e probabilidades são fixas." />
        {error && <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>}
        <ol>{stages.map((stage) => <li key={stage.id} className="ds-type-body p-3">{stage.label} · {stage.probability}%</li>)}</ol>
    </WorkspaceFrame>;
}
