import { Suspense } from 'react';
import { getLeads } from '@crm/back/api/leads';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { LeadsClientPage } from './client-page';

export const metadata = {
    title: 'Leads | Infodive CRM',
};

export default async function LeadsPage() {
    const leads = await runWithNextContext(() => getLeads());

    return (
        <Suspense fallback={<div className="text-white p-8">Carregando leads...</div>}>
            <LeadsClientPage initialLeads={leads} />
        </Suspense>
    );
}
