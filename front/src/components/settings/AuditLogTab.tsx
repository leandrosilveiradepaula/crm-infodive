'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import type { AuditCursor, AuditFilterOptions, AuditQueryInput, AuditQueryResult } from '@crm/back/contracts/audit-query';
import { getAuditEvents, getAuditFilterOptions } from '@/api-clients/audit';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const actionLabels: Record<string, string> = {
    'profile.identity_linked': 'Acesso vinculado',
    'profile.created': 'Usuário cadastrado',
    'profile.updated': 'Perfil atualizado',
    'profile.role_changed': 'Papel alterado',
    'profile.archived': 'Usuário arquivado',
    'file.upload_authorized': 'Envio de arquivo autorizado',
    'file.confirmed': 'Arquivo confirmado',
    'file.deleted': 'Arquivo excluído',
    'lead.created': 'Lead cadastrado',
    'lead.updated': 'Lead atualizado',
    'lead.deleted': 'Lead excluído',
    'opportunity.created': 'Oportunidade criada',
    'opportunity.updated': 'Oportunidade atualizada',
    'opportunity.deleted': 'Oportunidade excluída',
};
const entityLabels: Record<string, string> = { profiles: 'Usuário', organizations: 'Organização', stored_files: 'Arquivo', leads: 'Lead', deals: 'Oportunidade' };
function displayLabel(labels: Readonly<Record<string, string>>, value: string) {
    return Object.hasOwn(labels, value) ? labels[value] : value;
}
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });

export function AuditLogTab() {
    const { can } = usePermissions();
    return can('audit:view') ? <AuditQueryPanel /> : <p role="alert" className="ds-type-body text-muted-foreground">Sem permissão para consultar a auditoria.</p>;
}

function AuditQueryPanel() {
    const id = useId();
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [actorId, setActorId] = useState('');
    const [action, setAction] = useState('');
    const [pageSize, setPageSize] = useState(25);
    const [query, setQuery] = useState<AuditQueryInput>({ pageSize: 25 });
    const [history, setHistory] = useState<(AuditCursor | undefined)[]>([]);
    const [result, setResult] = useState<AuditQueryResult | null>(null);
    const [options, setOptions] = useState<AuditFilterOptions>({ people: [], actions: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let live = true;
        Promise.all([getAuditEvents(query), getAuditFilterOptions()]).then(([page, filters]) => {
            if (live) { setResult(page); setOptions(filters); }
        }).catch((reason: unknown) => {
            if (live) { setResult(null); setError(reason instanceof Error ? reason.message : 'Não foi possível consultar a auditoria.'); }
        }).finally(() => { if (live) setLoading(false); });
        return () => { live = false; };
    }, [query, attempt]);

    function changeQuery(next: AuditQueryInput) {
        setLoading(true);
        setError(null);
        setQuery(next);
    }

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setHistory([]);
        changeQuery({ pageSize, actorId: actorId || undefined, action: action || undefined,
            from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(to).toISOString() : undefined });
    }

    return <section aria-label="Consulta da auditoria" className="space-y-4">
        <form onSubmit={applyFilters} className="surface-panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Filtros da auditoria">
            <div className="space-y-1"><Label htmlFor={id + '-from'}>Início do período</Label><Input id={id + '-from'} type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor={id + '-to'}>Fim do período</Label><Input id={id + '-to'} type="datetime-local" value={to} onChange={(event) => setTo(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor={id + '-person'}>Pessoa</Label><NativeSelect className="ds-type-control w-full h-[var(--ds-control-height-default)] rounded-[var(--radius-control)] border border-input bg-surface-raised px-[var(--ds-control-padding-field)]" id={id + '-person'} value={actorId} onChange={(event) => setActorId(event.target.value)}><option value="">Todas as pessoas</option>{options.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</NativeSelect></div>
            <div className="space-y-1"><Label htmlFor={id + '-action'}>Tipo de ação</Label><NativeSelect className="ds-type-control w-full h-[var(--ds-control-height-default)] rounded-[var(--radius-control)] border border-input bg-surface-raised px-[var(--ds-control-padding-field)]" id={id + '-action'} value={action} onChange={(event) => setAction(event.target.value)}><option value="">Todas as ações</option>{options.actions.map((value) => <option key={value} value={value}>{displayLabel(actionLabels, value)}</option>)}</NativeSelect></div>
            <div className="space-y-1"><Label htmlFor={id + '-size'}>Eventos por página</Label><NativeSelect className="ds-type-control w-full h-[var(--ds-control-height-default)] rounded-[var(--radius-control)] border border-input bg-surface-raised px-[var(--ds-control-padding-field)]" id={id + '-size'} value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>{[25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}</NativeSelect></div>
            <div className="flex flex-wrap items-end gap-2"><Button type="submit" disabled={loading}>Aplicar filtros</Button><Button type="button" variant="outline" disabled={loading} onClick={() => { setFrom(''); setTo(''); setActorId(''); setAction(''); setPageSize(25); setHistory([]); changeQuery({ pageSize: 25 }); }}>Limpar filtros</Button></div>
            <p className="ds-type-metadata text-muted-foreground sm:col-span-2 lg:col-span-3">Datas e horários no seu fuso local. O período inclui os dois limites informados.</p>
        </form>
        {loading ? <p role="status" className="ds-type-body text-muted-foreground">Consultando auditoria...</p> : error ? <div className="space-y-2"><p role="alert" className="ds-type-body text-destructive-readable">{error}</p><Button type="button" variant="outline" onClick={() => { setLoading(true); setError(null); setAttempt((value) => value + 1); }}>Tentar novamente</Button></div> : <>
            {result?.events.length ? <Table><TableCaption>Eventos de auditoria</TableCaption><TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>Quem</TableHead><TableHead>Ação</TableHead><TableHead>Registro</TableHead></TableRow></TableHeader><TableBody>{result.events.map((event) => <TableRow key={event.id}>
                <TableCell><time dateTime={event.occurredAt}>{dateFormat.format(new Date(event.occurredAt))}</time></TableCell>
                <TableCell className="whitespace-normal"><p>{event.actorName}</p><p className="ds-type-metadata text-muted-foreground break-all">{event.actorId}</p></TableCell>
                <TableCell>{displayLabel(actionLabels, event.action)}</TableCell>
                <TableCell className="whitespace-normal"><p>{displayLabel(entityLabels, event.entity)}</p><p className="ds-type-metadata text-muted-foreground break-all">{event.entityId}</p></TableCell>
            </TableRow>)}</TableBody></Table> : <p role="status" className="ds-type-body text-muted-foreground">Nenhum evento encontrado para os filtros informados.</p>}
            <nav aria-label="Paginação da auditoria" className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" disabled={!history.length} onClick={() => { changeQuery({ ...query, cursor: history.at(-1) }); setHistory(history.slice(0, -1)); }}>Página anterior</Button><span className="ds-type-metadata text-muted-foreground" aria-live="polite">Página {history.length + 1}</span><Button type="button" variant="outline" disabled={!result?.nextCursor} onClick={() => { if (result?.nextCursor) { setHistory([...history, query.cursor]); changeQuery({ ...query, cursor: result.nextCursor }); } }}>Próxima página</Button></nav>
        </>}
    </section>;
}
