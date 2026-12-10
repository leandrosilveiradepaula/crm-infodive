'use client';
import { Button } from '@/components/ui/button';

import { useRouter } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { ActivityRemindersPanel } from '@/components/activities/ActivityRemindersPanel';

export const AiActionsWidget = () => {
    const router = useRouter();

    return (
        <ActivityRemindersPanel compact maxItems={5} footer={
            <Button type="button" variant="ghost" className="w-full" onClick={() => router.push('/activities')}>
                <ArrowUpRight aria-hidden="true" />
                Ver todos os lembretes
            </Button>
        } />
    );
};
