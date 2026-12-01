'use client';
import { Button } from '@/components/ui/button';

import { useRouter } from 'next/navigation';
import { ArrowUpRight } from 'lucide-react';
import { AiSuggestionsPanel } from '@/components/activities/AiSuggestionsPanel';

export const AiActionsWidget = () => {
    const router = useRouter();

    return (
        <div className="flex flex-col h-full">
            <AiSuggestionsPanel compact maxItems={5} />

            <Button type="button" variant="outline" className="w-full mt-4 shrink-0" onClick={() => router.push('/activities')}>
                <ArrowUpRight className="h-4 w-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                Ver Todas as Sugestões
            </Button>
        </div>
    );
};
