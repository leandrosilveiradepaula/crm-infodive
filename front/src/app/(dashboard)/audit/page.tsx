import { AuditLogTab } from '@/components/settings/AuditLogTab';
import { PageHeader } from '@/components/layout/PageHeader';

export const metadata = { title: 'Auditoria | Infodive CRM' };

export default function AuditPage() {
    return <div className="space-y-6"><PageHeader title="Auditoria" description="Consulte quem fez o quê e quando na organização." /><AuditLogTab /></div>;
}
