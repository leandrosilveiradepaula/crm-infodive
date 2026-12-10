'use client';

import { useId, useState } from 'react';
import type { QuoteItemImportReport } from '@crm/back/contracts/quote-item-import';
import { importOpportunityItems } from '@/api-clients/opportunities';
import { Button } from '@/components/ui/button';
import { ThemeInput, ThemeLabel, ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { buildQuoteRows, QUOTE_FIELDS, readQuoteSheet, type QuoteMapping, type QuoteSheet } from './quoteImportSheet';

export function QuoteImportPanel({ dealId, revision, onBusyChange, onImported, onClose }: {
    dealId: string;
    revision: number;
    onBusyChange: (busy: boolean) => void;
    onImported: (report: QuoteItemImportReport) => void;
    onClose: () => void;
}) {
    const id = useId();
    const [sheet, setSheet] = useState<QuoteSheet | null>(null);
    const [mapping, setMapping] = useState<QuoteMapping>({});
    const [report, setReport] = useState<QuoteItemImportReport | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const rows = sheet ? buildQuoteRows(sheet, mapping) : [];

    async function run(action: () => Promise<void>, fallback: string) {
        setError('');
        setBusy(true);
        onBusyChange(true);
        try {
            await action();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : fallback);
        } finally {
            setBusy(false);
            onBusyChange(false);
        }
    }

    function open(file: File) {
        setSheet(null);
        setReport(null);
        void run(async () => {
            const next = await readQuoteSheet(file);
            setSheet(next);
            setMapping(next.mapping);
        }, 'Não foi possível ler a planilha.');
    }

    function send() {
        void run(async () => {
            const result = await importOpportunityItems(dealId, { revision, rows });
            setSheet(null);
            setReport(result);
            onImported(result);
        }, 'Não foi possível importar a cotação.');
    }

    return <section aria-labelledby={id + '-title'} className="space-y-3 border-t border-border pt-3">
        <h3 id={id + '-title'} className="ds-type-emphasis">Importar cotação</h3>
        <p className="ds-type-metadata text-muted-foreground">
            Cada linha precisa de custo e margem, ou de preço unitário. Margem em pontos percentuais (20 = 20%).
            Um SKU do catálogo vincula o Produto; os demais entram como Item avulso.
        </p>
        <div>
            <ThemeLabel htmlFor={id + '-file'}>Arquivo da cotação</ThemeLabel>
            <ThemeInput id={id + '-file'} type="file" accept=".xlsx,.csv" disabled={busy}
                onChange={event => { const file = event.target.files?.[0]; if (file) open(file); }} />
        </div>
        {error && <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>}
        {sheet && <fieldset disabled={busy} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {QUOTE_FIELDS.map(field => <div key={field.key}>
                <ThemeLabel htmlFor={id + field.key}>{'Coluna de ' + field.label}</ThemeLabel>
                <ThemeSelect id={id + field.key} value={mapping[field.key] ?? ''} onChange={event => setMapping(current => ({
                    ...current, [field.key]: event.target.value === '' ? undefined : Number(event.target.value),
                }))}>
                    <option value="">Não importar</option>
                    {sheet.headers.map((header, index) => <option key={index} value={index}>{header || 'Coluna ' + (index + 1)}</option>)}
                </ThemeSelect>
            </div>)}
        </fieldset>}
        {report && <div role="status" aria-label="Resultado da importação" className="ds-type-body">
            <p>{report.imported === 1 ? '1 Item importado.' : report.imported + ' Itens importados.'}
                {report.rejected.length > 0 && ' Linhas recusadas:'}</p>
            {report.rejected.length > 0 && <ul className="max-h-48 overflow-y-auto">
                {report.rejected.map(entry => <li key={entry.line}>Linha {entry.line}: {entry.reason}</li>)}
            </ul>}
        </div>}
        <div className="flex flex-wrap gap-2">
            {sheet && <Button type="button" disabled={busy || !rows.length || (mapping.sku === undefined && mapping.name === undefined)} onClick={send}>
                {busy ? 'Importando…' : 'Importar ' + rows.length + (rows.length === 1 ? ' linha' : ' linhas')}
            </Button>}
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Fechar importação</Button>
        </div>
    </section>;
}
