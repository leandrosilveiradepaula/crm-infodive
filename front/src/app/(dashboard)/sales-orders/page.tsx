import { permanentRedirect } from 'next/navigation';

export default function SalesOrdersRedirectPage() {
    permanentRedirect('/sales?tab=orders');
}
