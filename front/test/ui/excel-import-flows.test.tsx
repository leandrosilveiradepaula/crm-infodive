import ExcelJS from 'exceljs';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImportCustomersModal } from '@/components/customers/ImportCustomersModal';
import { parseImportFile } from '@/components/pipeline/importDealProductsHelpers';
import { LEGACY_XLS_UNSUPPORTED_ERROR, parseExcel } from '@/utils/excelParser';

const mocks = vi.hoisted(() => ({
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    toastWarning: vi.fn(),
    routerRefresh: vi.fn(),
    bulkCreateAccounts: vi.fn(),
}));

vi.mock('sonner', () => ({
    toast: {
        success: mocks.toastSuccess,
        error: mocks.toastError,
        warning: mocks.toastWarning,
    },
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({
        refresh: mocks.routerRefresh,
    }),
}));

vi.mock('@/api-clients/customers', () => ({
    bulkCreateAccounts: mocks.bulkCreateAccounts,
}));

async function createSyntheticXlsxFile(rows: unknown[][], filename: string): Promise<File> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Dados');
    for (const row of rows) {
        sheet.addRow(row);
    }
    const buffer = await workbook.xlsx.writeBuffer();
    return new File([buffer], filename, {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
}

describe('ExcelJS spreadsheet imports (customers and deal products)', () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubGlobal('fetch', fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('parseImportFile (deal quotation import)', () => {
        it('parses synthetic XLSX spreadsheets with exceljs and detects columns', async () => {
            const file = await createSyntheticXlsxFile(
                [
                    ['SKU', 'Produto', 'Qtd', 'Custo'],
                    ['HW-100', 'Switch Gerenciável 24P', 2, 3450.5],
                    ['SW-200', 'Licença Anual Firewall', 1, 1890],
                ],
                'cotacao-sintetica.xlsx',
            );

            const onAsync = vi.fn();
            const result = await parseImportFile(file, onAsync);

            expect(onAsync).not.toHaveBeenCalled();
            expect(result.headers).toEqual(['SKU', 'Produto', 'Qtd', 'Custo']);
            expect(result.rows).toEqual([
                ['HW-100', 'Switch Gerenciável 24P', 2, 3450.5],
                ['SW-200', 'Licença Anual Firewall', 1, 1890],
            ]);
            expect(result.mapping.sku).toBe('SKU');
            expect(result.mapping.name).toBe('Produto');
            expect(result.mapping.cost).toBe('Custo');
        });

        it('discards completely empty rows between header and data and serializes Date cells as ISO strings', async () => {
            const quotationDate = new Date(Date.UTC(2026, 11, 8, 0, 0, 0));
            const file = await createSyntheticXlsxFile(
                [
                    ['SKU', 'Produto', 'Qtd', 'Custo', 'Validade'],
                    [],
                    ['HW-300', 'Servidor Blade', 1, 12500, quotationDate],
                ],
                'cotacao-vazia-e-data.xlsx',
            );

            const rawRows = await parseExcel(file);
            expect(rawRows).toEqual([
                ['SKU', 'Produto', 'Qtd', 'Custo', 'Validade'],
                ['HW-300', 'Servidor Blade', 1, 12500, '2026-12-08T00:00:00.000Z'],
            ]);

            const result = await parseImportFile(file, vi.fn());
            expect(result.headers).toEqual(['SKU', 'Produto', 'Qtd', 'Custo', 'Validade']);
            expect(result.rows).toEqual([
                ['HW-300', 'Servidor Blade', 1, 12500, '2026-12-08T00:00:00.000Z'],
            ]);
        });

        it('parses synthetic CSV spreadsheets', async () => {
            const file = new File(
                ['SKU,Produto,Qtd,Custo\nCSV-1,Access Point,3,950'],
                'cotacao-sintetica.csv',
                { type: 'text/csv' },
            );

            const result = await parseImportFile(file, vi.fn());

            expect(result.headers).toEqual(['SKU', 'Produto', 'Qtd', 'Custo']);
            expect(result.rows).toEqual([['CSV-1', 'Access Point', '3', '950']]);
        });

        it('rejects legacy .xls files with a clear Portuguese error message', async () => {
            const legacyFile = new File(['legacy-xls-content'], 'cotacao-antiga.xls', {
                type: 'application/vnd.ms-excel',
            });

            await expect(parseImportFile(legacyFile, vi.fn())).rejects.toThrow(
                LEGACY_XLS_UNSUPPORTED_ERROR,
            );
        });
    });

    describe('ImportCustomersModal', () => {
        it('parses a synthetic XLSX file via exceljs and sends rows to /api/customers/import', async () => {
            fetchMock.mockResolvedValue({
                ok: true,
                json: async () => ({
                    mappedData: [
                        {
                            name: 'Empresa Sintética LTDA',
                            cnpj: '12345678000199',
                            city: 'Curitiba',
                            state: 'PR',
                        },
                    ],
                }),
            });

            render(<ImportCustomersModal isOpen onClose={vi.fn()} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const xlsxFile = await createSyntheticXlsxFile(
                [
                    ['Nome', 'CNPJ', 'Cidade', 'UF'],
                    ['Empresa Sintética LTDA', '12.345.678/0001-99', 'Curitiba', 'PR'],
                ],
                'contas-sinteticas.xlsx',
            );

            fireEvent.change(input, { target: { files: [xlsxFile] } });
            fireEvent.click(screen.getByRole('button', { name: 'Analisar Planilha' }));

            await waitFor(() => {
                expect(fetchMock).toHaveBeenCalledTimes(1);
            });

            const [url, options] = fetchMock.mock.calls[0];
            expect(url).toBe('/api/customers/import');
            const payload = JSON.parse(options.body as string) as {
                fileName: string;
                fileContent: string;
            };
            expect(payload.fileName).toBe('contas-sinteticas.xlsx');
            expect(JSON.parse(payload.fileContent)).toEqual([
                ['Nome', 'CNPJ', 'Cidade', 'UF'],
                ['Empresa Sintética LTDA', '12.345.678/0001-99', 'Curitiba', 'PR'],
            ]);
            expect(await screen.findByText('Empresa Sintética LTDA')).toBeTruthy();
            expect(mocks.toastSuccess).toHaveBeenCalledWith('Arquivo analisado com sucesso!');
        });

        it('parses a synthetic CSV file and sends rows to /api/customers/import', async () => {
            fetchMock.mockResolvedValue({
                ok: true,
                json: async () => ({
                    mappedData: [{ name: 'Cliente CSV SA', cnpj: '98765432000111' }],
                }),
            });

            render(<ImportCustomersModal isOpen onClose={vi.fn()} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const csvFile = new File(
                ['Nome,CNPJ\nCliente CSV SA,98.765.432/0001-11'],
                'contas-sinteticas.csv',
                { type: 'text/csv' },
            );

            fireEvent.change(input, { target: { files: [csvFile] } });
            fireEvent.click(screen.getByRole('button', { name: 'Analisar Planilha' }));

            await waitFor(() => {
                expect(fetchMock).toHaveBeenCalledTimes(1);
            });

            const [, options] = fetchMock.mock.calls[0];
            const payload = JSON.parse(options.body as string) as { fileContent: string };
            expect(JSON.parse(payload.fileContent)).toEqual([
                ['Nome', 'CNPJ'],
                ['Cliente CSV SA', '98.765.432/0001-11'],
            ]);
        });

        it('rejects legacy .xls files with a clear Portuguese message and does not call the API', async () => {
            render(<ImportCustomersModal isOpen onClose={vi.fn()} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const legacyFile = new File(['legacy-biff'], 'contas-antigas.xls', {
                type: 'application/vnd.ms-excel',
            });

            fireEvent.change(input, { target: { files: [legacyFile] } });
            fireEvent.click(screen.getByRole('button', { name: 'Analisar Planilha' }));

            await waitFor(() => {
                expect(mocks.toastError).toHaveBeenCalledWith(LEGACY_XLS_UNSUPPORTED_ERROR);
            });
            expect(fetchMock).not.toHaveBeenCalled();
        });
    });
});
