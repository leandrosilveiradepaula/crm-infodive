import { useState } from 'react';
import { FileText, UserCircle, Shield, Database, Lock } from 'lucide-react';
import { useAuditLogs } from '../../hooks/useAuditLogs';
import { defaultAuditFilters, type AuditFilters, type AuditPeriod, type AuditCategory } from '@/lib/audit-history';
import { FilterBar, FilterControls, FilterSearch, FilterSelect } from '@/components/layout/FilterBar';
import { WorkspaceFrame, WorkspacePanel, WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';
import { Button } from '@/components/ui/button';
import { Typography } from '@/components/ui/typography';

const categories: Record<string, string> = {auth:'Autenticação',system:'Sistema',security:'Segurança',lead:'Leads',deal:'Oportunidades',other:'Outras categorias'};
const categoryIcon = (category: string | null) => {
    switch (category) {
        case 'auth': return <Lock aria-hidden="true" className="h-4 w-4 text-warning-readable" />;
        case 'system': return <Database aria-hidden="true" className="h-4 w-4 text-primary" />;
        case 'security': return <Shield aria-hidden="true" className="h-4 w-4 text-destructive-readable" />;
        default: return <FileText aria-hidden="true" className="h-4 w-4 text-muted-foreground" />;
    }
};

export const AuditLogTab = () => {
    const history = useAuditLogs();
    const [filters, setFilters] = useState<AuditFilters>({ ...defaultAuditFilters });
    return <WorkspaceFrame>
        <form onSubmit={e => { e.preventDefault(); history.applyFilters(filters); }}>
            <FilterBar>
                <FilterSearch aria-label="Buscar por usuário ou ação" placeholder="Buscar por usuário ou ação..." value={filters.search} maxLength={120} onChange={e => setFilters(f => ({...f, search:e.target.value}))} />
                <FilterControls>
                    <FilterSelect aria-label="Período da auditoria" value={filters.period} onChange={e => setFilters(f => ({...f, period:e.target.value as AuditPeriod}))}>
                        <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option><option value="all">Todo o histórico</option>
                    </FilterSelect>
                    <FilterSelect aria-label="Categoria da auditoria" value={filters.category} onChange={e => setFilters(f => ({...f, category:e.target.value as AuditCategory}))}>
                        <option value="all">Todas as categorias</option>{Object.entries(categories).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
                    </FilterSelect>
                </FilterControls>
                <Button type="submit">Filtrar</Button>
                <Button type="button" variant="outline" onClick={() => {setFilters({...defaultAuditFilters});history.applyFilters(defaultAuditFilters);}}>Limpar filtros</Button>
            </FilterBar>
        </form>
        <WorkspacePanel aria-busy={history.loading}>
            <WorkspacePanelHeader title="Registro de Atividades" description="Até 50 registros por página, do mais recente ao mais antigo." />
            {history.loading ? <p role="status" className="text-body-ui text-muted-foreground">Consultando registros...</p> : history.error ?
                <div className="space-y-3"><p role="alert" className="text-body-ui text-destructive-readable">Não foi possível confirmar a consulta de auditoria.</p><Button variant="outline" onClick={history.retry}>Tentar novamente</Button></div> : <>
                <p role="status" className="text-metadata-ui text-muted-foreground">Página {history.page} · {history.logs.length} registros exibidos</p>
                {history.logs.length === 0 ? <div className="py-8 text-center"><Typography as="p" variant="body">Nenhum registro corresponde aos filtros.</Typography><Typography as="p" variant="metadata">Altere o período, a categoria ou a busca para consultar outros registros.</Typography></div> :
                    <ul aria-label="Registros de auditoria" className="divide-y divide-border">
                        {history.logs.map(log => <li key={log.id} data-audit-id={log.id} className="flex min-w-0 items-start gap-3 py-3">
                            <div className="rounded-[var(--radius-control)] border border-border bg-muted p-2">{categoryIcon(log.category)}</div>
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-start justify-between gap-2"><p className="text-body-ui font-semibold text-foreground [overflow-wrap:anywhere]">{log.action}</p><span className="text-metadata-ui text-muted-foreground">{log.timestamp ? new Date(log.timestamp).toLocaleString('pt-BR') : 'Data não registrada'}</span></div>
                                {log.details && <p className="text-body-ui text-muted-foreground mt-2 [overflow-wrap:anywhere]">{log.details}</p>}
                                <div className="mt-2 flex flex-wrap items-center gap-2 text-metadata-ui text-muted-foreground [overflow-wrap:anywhere]"><span className="inline-flex min-w-0 items-center gap-1"><UserCircle aria-hidden="true" className="h-4 w-4 shrink-0" /><span className="min-w-0 [overflow-wrap:anywhere]">{log.user}</span></span><span>IP: {log.ip ?? 'Não registrado'}</span><span>{log.category && Object.prototype.hasOwnProperty.call(categories, log.category) ? categories[log.category] : log.category || 'Sem categoria'}</span></div>
                            </div>
                        </li>)}
                    </ul>}
                <nav aria-label="Paginação da auditoria" className="flex flex-wrap items-center justify-end gap-2"><Button variant="outline" disabled={!history.hasPrevious} onClick={history.previous}>Anterior</Button><Button variant="outline" disabled={!history.hasNext} onClick={history.next}>Próxima</Button></nav>
            </>}
        </WorkspacePanel>
    </WorkspaceFrame>;
};
