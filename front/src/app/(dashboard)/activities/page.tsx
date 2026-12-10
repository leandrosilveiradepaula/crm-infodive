import { PermissionGate } from '@/components/auth/PermissionGate';
import { ActivitiesClientPage } from './client-page';

export const metadata = {
    title: 'Atividades | Infodive CRM',
};

export default function ActivitiesPage() {
    return (
        <PermissionGate permission="activities:read" fallback={<p>Atividades indisponíveis para seu perfil.</p>}>
            <ActivitiesClientPage />
        </PermissionGate>
    );
}
