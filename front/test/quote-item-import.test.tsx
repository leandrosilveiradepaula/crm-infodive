import ExcelJS from 'exceljs';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OpportunityItemsDialog } from '@/components/pipeline/OpportunityItemsDialog';
import { buildQuoteRows, readQuoteSheet } from '@/components/pipeline/quoteImportSheet';

const mocks = vi.hoisted(() => ({ list: vi.fn(), mutate: vi.fn(), importItems: vi.fn(), accounts: vi.fn() }));
vi.mock('@/api-clients/opportunities', () => ({
    listOpportunityItems: mocks.list, mutateOpportunityItems: mocks.mutate, importOpportunityItems: mocks.importItems,
}));
vi.mock('@/api-clients/customers', () => ({ getAccounts: mocks.accounts }));

async function xlsx(rows: unknown[][]): Promise<File> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Cotação');
    rows.forEach((row, index) => { sheet.getRow(index + 1).values = row as ExcelJS.CellValue[]; });
    return new File([await workbook.xlsx.writeBuffer()], 'cotacao-sintetica.xlsx');
}

const quote = [
    ['Cotação sintética'],
    ['SKU', 'Produto', 'Qtd', 'Custo', 'Margem (%)', 'Preço de venda'],
    ['SYN-1', 'Roteador sintético', 2, 400.1 + 0.2, 20],
    [],
    ['SYN-2', 'Licença sintética', 1, '', '', 'R$ 90,00'],
];

describe('quotation import (Story 6.4)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.accounts.mockResolvedValue([]);
        mocks.list.mockResolvedValue({ items: [], revision: 3, value_cents: 0, currency: 'BRL' });
    });

    it('detects the columns and keeps the spreadsheet line numbers, skipping blank lines', async () => {
        const sheet = await readQuoteSheet(await xlsx(quote));
        expect(sheet.mapping).toEqual({ sku: 0, name: 1, quantity: 2, cost: 3, margin: 4, price: 5 });
        expect(buildQuoteRows(sheet, sheet.mapping)).toEqual([
            { line: 3, sku: 'SYN-1', name: 'Roteador sintético', quantity: '2', cost: '400.3', margin: '20', price: '', exchange_rate: '', category: '' },
            { line: 5, sku: 'SYN-2', name: 'Licença sintética', quantity: '1', cost: '', margin: '', price: 'R$ 90,00', exchange_rate: '', category: '' },
        ]);
    });

    it('keeps CSV line numbers too', async () => {
        const sheet = await readQuoteSheet(new File(['SKU,Produto,Qtd,Custo\n\nCSV-1,Access Point,3,950\n'], 'cotacao.csv'));
        expect(buildQuoteRows(sheet, sheet.mapping)).toMatchObject([{ line: 3, sku: 'CSV-1', quantity: '3', cost: '950' }]);
    });

    it('reads the category column of the sheet (Story 13.4)', async () => {
        const sheet = await readQuoteSheet(new File(['SKU,Produto,Qtd,Custo,Categoria\n,Suporte,1,100,Serviços\n'], 'cotacao.csv'));
        expect(sheet.mapping.category).toBe(4);
        expect(buildQuoteRows(sheet, sheet.mapping)).toMatchObject([{ name: 'Suporte', category: 'Serviços' }]);
    });

    it('refuses a file without data lines', async () => {
        await expect(readQuoteSheet(await xlsx([['SKU', 'Produto']]))).rejects.toThrow('não tem linhas');
    });

    it('sends the mapped rows with the revision and lists what was imported and refused', async () => {
        const user = userEvent.setup();
        const onSaved = vi.fn();
        mocks.importItems.mockResolvedValue({
            imported: 1, rejected: [{ line: 5, reason: 'Informe o preço unitário quando não houver margem.' }],
            snapshot: { revision: 4, value_cents: 100_075, currency: 'BRL', items: [{
                id: 'item-1', name: 'Roteador sintético', quantity: 2, pricing_model: 'one_time', is_optional: false,
                parent_id: null, unit_price_cents: 50_038,
            }] },
        });
        render(<OpportunityItemsDialog deal={{ id: 'deal-1', title: 'Projeto sintético' }} editable onClose={vi.fn()} onSaved={onSaved} />);
        await user.click(await screen.findByRole('button', { name: 'Importar cotação' }));
        await user.upload(screen.getByLabelText('Arquivo da cotação'), await xlsx(quote));
        await user.selectOptions(await screen.findByLabelText('Coluna de Preço unitário'), '');
        await user.click(screen.getByRole('button', { name: 'Importar 2 linhas' }));

        const report = await screen.findByRole('status', { name: 'Resultado da importação' });
        expect(report).toHaveTextContent('1 Item importado');
        expect(within(report).getByRole('listitem')).toHaveTextContent('Linha 5: Informe o preço unitário');
        expect(screen.getByRole('row', { name: /Roteador sintético/ })).toBeInTheDocument();
        expect(mocks.importItems).toHaveBeenCalledExactlyOnceWith('deal-1', { revision: 3, rows: [
            expect.objectContaining({ line: 3, sku: 'SYN-1', price: '' }),
            expect.objectContaining({ line: 5, sku: 'SYN-2', price: '' }),
        ] });
        expect(onSaved).toHaveBeenCalledOnce();
    });

    it('shows the server refusal and does not report success', async () => {
        const user = userEvent.setup();
        const onSaved = vi.fn();
        mocks.importItems.mockRejectedValue(new Error('A oportunidade está encerrada.'));
        render(<OpportunityItemsDialog deal={{ id: 'deal-1', title: 'Projeto sintético' }} editable onClose={vi.fn()} onSaved={onSaved} />);
        await user.click(await screen.findByRole('button', { name: 'Importar cotação' }));
        await user.upload(screen.getByLabelText('Arquivo da cotação'), await xlsx(quote));
        await user.click(await screen.findByRole('button', { name: 'Importar 2 linhas' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('A oportunidade está encerrada.');
        expect(screen.queryByRole('status', { name: 'Resultado da importação' })).not.toBeInTheDocument();
        expect(onSaved).not.toHaveBeenCalled();
    });
});
