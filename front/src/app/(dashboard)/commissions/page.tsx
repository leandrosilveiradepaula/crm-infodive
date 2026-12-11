import { CommissionStatement } from '@/components/commissions/CommissionStatement';
import { PageHeader } from '@/components/layout/PageHeader';

export default function CommissionsPage() {
    return (
        <div className="ds-workspace-stack">
            <PageHeader title="Comissões" description="Extrato das comissões e a situação de cada uma." />
            <CommissionStatement />
        </div>
    );
}
