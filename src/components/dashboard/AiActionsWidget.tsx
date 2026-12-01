'use client';
import { Button } from '@/components/ui/button';

import { useRouter } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { AiSuggestionsPanel } from '@/components/activities/AiSuggestionsPanel';

export const AiActionsWidget = () => {
    const router = useRouter();

    return (
        <AiSuggestionsPanel compact maxItems={5} footer={
            <Button type="button" variant="outline" className="w-full" onClick={() => router.push('/activities')}>
                <ArrowUpRight aria-hidden="true" />
                Ver todas as sugestões
            </Button>
        } />
    );
};
