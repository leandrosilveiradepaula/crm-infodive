import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

// Retire the record-dumping prototype. The current endpoint rechecks
// audit:view and returns only scoped readiness statuses, never CRM rows.
export default function DebugPage() {
    redirect('/api/health');
}
