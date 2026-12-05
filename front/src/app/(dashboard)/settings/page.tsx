import { SettingsClientPage } from './client-page';
import { getOrgSettings } from '@crm/back/api/settings';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const metadata = {
    title: 'Configurações | Infodive CRM',
};

export default async function SettingsPage() {
    const orgSettings = await runWithNextContext(() => getOrgSettings()).catch(() => ({ name: '', support_email: '' }));
    return <SettingsClientPage initialOrgSettings={orgSettings} />;
}
