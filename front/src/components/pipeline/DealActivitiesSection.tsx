'use client';

import { useEffect, useState } from 'react';
import type { Activity } from '@crm/back/contracts/activity';
import { getActivities } from '@/api-clients/activities';
import { ActivityRemindersPanel } from '@/components/activities/ActivityRemindersPanel';
import { DealActivityTimeline } from './DealActivityTimeline';

export function DealActivitiesSection({ dealId }: { dealId: string }) {
    const [history, setHistory] = useState<Activity[] | null>();
    const [revision, setRevision] = useState(0);

    useEffect(() => {
        let active = true;
        getActivities(dealId).then((activities) => {
            if (active) setHistory(activities);
        }).catch(() => {
            if (active) setHistory(null);
        });
        return () => { active = false; };
    }, [dealId, revision]);

    return (
        <section className="space-y-3">
            <h3 className="ds-type-section-title">Atividades recentes</h3>
            {history === undefined ? <p role="status">Carregando atividades…</p>
                : history === null ? <p role="alert">Não foi possível carregar as atividades.</p>
                    : <DealActivityTimeline activities={history} compact />}
            <ActivityRemindersPanel dealId={dealId} compact onAccepted={() => setRevision(value => value + 1)} />
        </section>
    );
}
