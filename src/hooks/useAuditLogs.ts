import { useEffect, useState } from 'react';
import { getAuditLogs } from '@/app/(dashboard)/settings/audit-actions';
import { defaultAuditFilters, type AuditFilters, type AuditQuery, type AuditPage, type AuditCursor } from '@/lib/audit-history';

type Navigation = { query: AuditQuery; previous: (AuditCursor | null)[] };
const initial = (): Navigation => ({ query: { ...defaultAuditFilters }, previous: [] });
export const useAuditLogs = () => {
    const [navigation, setNavigation] = useState<Navigation>(initial);
    const [settled, setSettled] = useState<{ request: Navigation; result: AuditPage | null } | null>(null);
    useEffect(() => {
        let active = true;
        getAuditLogs(navigation.query).then(result => {
            if (active) setSettled({ request: navigation, result });
        }).catch(() => { if (active) setSettled({ request: navigation, result: null }); });
        return () => { active = false; };
    }, [navigation]);
    const current = settled?.request === navigation ? settled : null;
    const result = current?.result;
    return {
        logs: result?.logs ?? [], loading: !current, error: current !== null && !result,
        page: navigation.previous.length + 1, hasPrevious: navigation.previous.length > 0, hasNext: !!result?.next,
        applyFilters: (filters: AuditFilters) => setNavigation({ query: { ...filters }, previous: [] }),
        retry: () => setNavigation(n => ({ ...n })),
        next: () => {
            if (!result?.next) return;
            setNavigation(n => n !== navigation ? n : ({ query: { ...n.query, asOf: result.asOf, before: result.next! }, previous: [...n.previous, n.query.before ?? null] }));
        },
        previous: () => {
            if (!navigation.previous.length || !result) return;
            setNavigation(n => n !== navigation ? n : ({ query: { ...n.query, asOf: result.asOf, before: n.previous.at(-1) ?? undefined }, previous: n.previous.slice(0, -1) }));
        },
    };
};
