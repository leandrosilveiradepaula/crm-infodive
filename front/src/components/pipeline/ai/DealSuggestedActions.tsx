'use client';

import { ActivityRemindersPanel } from '@/components/activities/ActivityRemindersPanel';

interface DealSuggestedActionsProps {
    dealId: string;
    onAccepted?: () => void;
}

export function DealSuggestedActions({ dealId, onAccepted }: DealSuggestedActionsProps) {
    return (
        <ActivityRemindersPanel
            dealId={dealId}
            onAccepted={onAccepted}
            compact
            maxItems={5}
        />
    );
}
