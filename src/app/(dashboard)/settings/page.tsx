import { SettingsClientPage } from './client-page';
import { getOrgSettings } from './actions';

export const metadata = {
    title: 'Configurações | CRM Next Gen',
};

export default async function SettingsPage() {
    const orgSettings = await getOrgSettings().catch(() => ({ name: '', support_email: '' }));
    return <SettingsClientPage initialOrgSettings={orgSettings} />;
}
