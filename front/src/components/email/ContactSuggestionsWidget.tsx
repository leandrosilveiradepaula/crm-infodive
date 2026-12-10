'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ContactSuggestion } from '@crm/back/contracts/contact-suggestion';
import { getSimpleAccounts } from '@/api-clients/customers';
import { approveContactSuggestion, getContactSuggestions, ignoreContactSender, rejectContactSuggestion } from '@/api-clients/mail';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { usePermissions } from '@/hooks/usePermissions';

type AccountOption = { id: string; name: string };
const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export function ContactSuggestionsWidget({ showEmptyState = false }: { showEmptyState?: boolean }) {
    const { can } = usePermissions();
    const [suggestions, setSuggestions] = useState<ContactSuggestion[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<string | null>(null);
    const [approving, setApproving] = useState<string | null>(null);
    const [accounts, setAccounts] = useState<AccountOption[] | null>(null);
    const [accountId, setAccountId] = useState('');
    const load = useCallback(async () => {
        setLoading(true); setError(null);
        try { setSuggestions(await getContactSuggestions()); }
        catch { setError('Não foi possível consultar as sugestões.'); }
        finally { setLoading(false); }
    }, []);
    useEffect(() => { void load(); }, [load]);

    async function startApproval(id: string) {
        setApproving(id); setAccountId(''); setError(null);
        if (accounts) return;
        try { setAccounts(await getSimpleAccounts()); }
        catch { setApproving(null); setError('Não foi possível consultar as Contas.'); }
    }

    async function resolve(id: string, decide: () => Promise<unknown>) {
        if (pending) return;
        setPending(id); setError(null);
        try {
            await decide();
            setSuggestions(previous => previous.filter(item => item.id !== id));
            setApproving(null);
        } catch (failure) { setError(errorMessage(failure, 'Não foi possível confirmar a alteração da sugestão.')); }
        finally { setPending(null); }
    }

    if (loading) return showEmptyState ? <p role="status">Consultando sugestões de contato…</p> : null;
    return <div className="space-y-3">
        {error && <div role="alert" className="space-y-2 text-destructive-readable"><p>{error}</p><Button type="button" variant="outline" onClick={() => void load()}>Atualizar lista</Button></div>}
        {suggestions.length === 0 && showEmptyState && !error && <p role="status">Nenhuma sugestão de contato pendente.</p>}
        {suggestions.length > 0 && <ul className="space-y-2">{suggestions.map(({ id, name, email }) => <li key={id} className="space-y-2 rounded-[var(--radius-panel)] border border-border p-3">
            <div className="min-w-0 break-words"><p className="text-body-ui">{name}</p><p className="text-metadata-ui text-muted-foreground">{email}</p></div>
            <div className="flex flex-wrap gap-2">
                {can('contacts:create') && <Button disabled={pending !== null} aria-label={`Aprovar sugestão de ${name}`} aria-expanded={approving === id} onClick={() => void startApproval(id)}>Aprovar</Button>}
                <Button variant="outline" disabled={pending !== null} aria-label={`Rejeitar sugestão de ${name}`} onClick={() => void resolve(id, () => rejectContactSuggestion(id))}>Rejeitar</Button>
                <Button variant="outline" disabled={pending !== null} aria-label={`Ignorar para sempre ${name}`} onClick={() => void resolve(id, () => ignoreContactSender(id))}>Ignorar para sempre</Button>
            </div>
            {approving === id && (accounts === null
                ? <p role="status" className="text-metadata-ui text-muted-foreground">Consultando Contas…</p>
                : accounts.length === 0
                    ? <p role="status" className="text-metadata-ui text-muted-foreground">Cadastre uma Conta antes de aprovar.</p>
                    : <div className="flex flex-wrap items-center gap-2">
                        <NativeSelect className="ds-type-control w-full h-[var(--ds-control-height-default)] rounded-[var(--radius-control)] border border-input bg-surface-raised px-[var(--ds-control-padding-field)]" aria-label={`Conta do contato ${name}`} value={accountId} onChange={event => setAccountId(event.target.value)}>
                            <option value="">Escolha a Conta</option>
                            {accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
                        </NativeSelect>
                        <Button disabled={!accountId || pending !== null} onClick={() => void resolve(id, () => approveContactSuggestion({ id, account_id: accountId }))}>Criar contato</Button>
                        <Button variant="outline" disabled={pending !== null} onClick={() => setApproving(null)}>Cancelar</Button>
                    </div>)}
        </li>)}</ul>}
    </div>;
}
