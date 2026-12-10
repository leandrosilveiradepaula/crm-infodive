'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { getContactSuggestions, ignoreContactForever, rejectContactSuggestion, type ContactSuggestionRecord } from '@/api-clients/contacts';

export function ContactSuggestionsWidget({ showEmptyState = false }: { showEmptyState?: boolean }) {
    const [suggestions, setSuggestions] = useState<ContactSuggestionRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<string | null>(null);
    const load = useCallback(async () => {
        setLoading(true); setError(null);
        try { setSuggestions(await getContactSuggestions()); }
        catch { setError('Não foi possível consultar as sugestões.'); }
        finally { setLoading(false); }
    }, []);
    useEffect(() => { void load(); }, [load]);
    async function resolve(suggestion: ContactSuggestionRecord, ignore: boolean) {
        if (pending) return;
        setPending(suggestion.id); setError(null);
        try {
            if (ignore) await ignoreContactForever(suggestion.id, suggestion.email ?? '');
            else await rejectContactSuggestion(suggestion.id);
            setSuggestions(previous => previous.filter(item => item.id !== suggestion.id));
        } catch { setError('Não foi possível confirmar a alteração da sugestão.'); }
        finally { setPending(null); }
    }
    if (loading) return showEmptyState ? <p role="status">Consultando sugestões de contato…</p> : null;
    return <div className="space-y-3">
        {error && <div role="alert" className="space-y-2 text-destructive-readable"><p>{error}</p><Button type="button" variant="outline" onClick={() => void load()}>Tentar novamente</Button></div>}
        {suggestions.length === 0 && showEmptyState && !error && <p role="status">Nenhuma sugestão de contato pendente.</p>}
        {suggestions.length > 0 && <>
            {/* A Story 10.6 reabilita a aprovação ao portar sugestões para a base nova. */}
            <p className="text-body-ui text-muted-foreground">A aprovação de sugestões volta em breve. Cadastre contatos dentro da Conta.</p>
            <ul className="space-y-2">{suggestions.map(suggestion => <li key={suggestion.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-border p-3">
                <div><p className="text-body-ui">{suggestion.name || 'Sem nome'}</p><p className="text-metadata-ui text-muted-foreground">{suggestion.email}</p></div>
                <div className="flex flex-wrap gap-2">
                    <Button disabled aria-label={`Aprovar sugestão de ${suggestion.name || 'contato'} indisponível; a aprovação volta em breve`}>Aprovar</Button>
                    <Button variant="outline" disabled={pending !== null} onClick={() => void resolve(suggestion, false)}>Rejeitar</Button>
                    <Button variant="outline" disabled={pending !== null || !suggestion.email} onClick={() => void resolve(suggestion, true)}>Ignorar para sempre</Button>
                </div>
            </li>)}</ul>
        </>}
    </div>;
}
