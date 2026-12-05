import { getAccounts } from '@crm/back/api/customers';
import { runWithNextContext } from '@/lib/next-request-adapter';
import CustomersClientPage from './client-page';

export default async function CustomersPage() {
    const accounts = await runWithNextContext(() => getAccounts());

    return <CustomersClientPage initialAccounts={accounts} />;
}
