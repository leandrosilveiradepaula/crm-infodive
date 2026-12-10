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
    importAccounts: vi.fn(),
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
    importAccounts: mocks.importAccounts,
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

describe('Manual spreadsheet imports (customers and deal products, without AI)', () => {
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
            expect(fetchMock).not.toHaveBeenCalled();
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

            expect(fetchMock).not.toHaveBeenCalled();
            expect(result.headers).toEqual(['SKU', 'Produto', 'Qtd', 'Custo']);
            expect(result.rows).toEqual([['CSV-1', 'Access Point', '3', '950']]);
        });

        it('parses synthetic NF-e XML files without external AI calls', async () => {
            const xml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc>
  <NFe>
    <infNFe>
      <det nItem="1">
        <prod>
          <cProd>XML-900</cProd>
          <xProd>Storage NAS 4 Baias</xProd>
          <NCM>84717040</NCM>
          <CFOP>5102</CFOP>
          <qCom>2</qCom>
          <vUnCom>4200.00</vUnCom>
          <vProd>8400.00</vProd>
        </prod>
      </det>
    </infNFe>
  </NFe>
</nfeProc>`;
            const xmlFile = new File([xml], 'cotacao-nfe.xml', { type: 'application/xml' });

            const onAsync = vi.fn();
            const result = await parseImportFile(xmlFile, onAsync);

            expect(onAsync).toHaveBeenCalledTimes(1);
            expect(fetchMock).not.toHaveBeenCalled();
            expect(result.rows).toEqual([
                ['XML-900', 'Storage NAS 4 Baias', 2, 4200, 8400, '84717040', '5102'],
            ]);
        });

        it('rejects PDF and image files now that external AI extraction is disabled', async () => {
            const pdfFile = new File(['%PDF-1.4'], 'cotacao.pdf', { type: 'application/pdf' });
            const imageFile = new File(['png-bytes'], 'print.png', { type: 'image/png' });

            await expect(parseImportFile(pdfFile, vi.fn())).rejects.toThrow(
                'Importação de imagens e PDFs foi desativada. Utilize arquivos .xlsx, .csv ou .xml.',
            );
            await expect(parseImportFile(imageFile, vi.fn())).rejects.toThrow(
                'Importação de imagens e PDFs foi desativada. Utilize arquivos .xlsx, .csv ou .xml.',
            );
            expect(fetchMock).not.toHaveBeenCalled();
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

    describe('ImportCustomersModal (manual column mapping, zero AI)', () => {
        it('parses a synthetic XLSX file via exceljs, allows manual column mapping, previews, and submits to importAccounts without any fetch/AI call', async () => {
            mocks.importAccounts.mockResolvedValue({
                created: 1,
                updated: 0,
                failed: 0,
                errors: [],
            });
            const onClose = vi.fn();

            render(<ImportCustomersModal isOpen onClose={onClose} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const xlsxFile = await createSyntheticXlsxFile(
                [
                    ['Col A', 'Col B', 'Col C', 'Col D'],
                    ['Empresa Sintética LTDA', '12.345.678/0001-99', 'Curitiba', 'PR'],
                ],
                'contas-sinteticas.xlsx',
            );

            fireEvent.change(input, { target: { files: [xlsxFile] } });
            fireEvent.click(screen.getByRole('button', { name: 'Ler Planilha' }));

            expect(await screen.findByText('Mapeamento Manual de Colunas')).toBeTruthy();

            fireEvent.change(screen.getByLabelText('Coluna para Razão Social / Nome'), {
                target: { value: 'Col A' },
            });
            fireEvent.change(screen.getByLabelText('Coluna para CNPJ'), {
                target: { value: 'Col B' },
            });
            fireEvent.change(screen.getByLabelText('Coluna para Cidade'), {
                target: { value: 'Col C' },
            });
            fireEvent.change(screen.getByLabelText('Coluna para UF'), {
                target: { value: 'Col D' },
            });

            fireEvent.click(screen.getByRole('button', { name: 'Ver Prévia' }));

            expect(await screen.findByText('Empresa Sintética LTDA')).toBeTruthy();
            expect(screen.getByText('12.345.678/0001-99')).toBeTruthy();

            fireEvent.click(screen.getByRole('button', { name: 'Confirmar e Importar' }));

            await waitFor(() => {
                expect(mocks.importAccounts).toHaveBeenCalledTimes(1);
            });
            expect(mocks.importAccounts).toHaveBeenCalledWith([
                {
                    name: 'Empresa Sintética LTDA',
                    cnpj: '12.345.678/0001-99',
                    city: 'Curitiba',
                    state: 'PR',
                },
            ]);
            expect(fetchMock).not.toHaveBeenCalled();
            expect(onClose).toHaveBeenCalledTimes(1);
        });

        it('displays per-row error report when importAccounts returns partial errors while valid rows succeed', async () => {
            mocks.importAccounts.mockResolvedValue({
                created: 1,
                updated: 0,
                failed: 1,
                errors: ['Linha 2: CNPJ/CPF inválido (informe 11 ou 14 dígitos).'],
            });
            const onClose = vi.fn();

            render(<ImportCustomersModal isOpen onClose={onClose} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const csvFile = new File(
                [
                    'Nome,CNPJ\nCliente Válido SA,98.765.432/0001-11\nCliente Inválido SA,1234',
                ],
                'contas-mistas.csv',
                { type: 'text/csv' },
            );

            fireEvent.change(input, { target: { files: [csvFile] } });
            fireEvent.click(screen.getByRole('button', { name: 'Ler Planilha' }));

            expect(await screen.findByText('Mapeamento Manual de Colunas')).toBeTruthy();
            fireEvent.click(screen.getByRole('button', { name: 'Ver Prévia' }));
            fireEvent.click(await screen.findByRole('button', { name: 'Confirmar e Importar' }));

            expect(await screen.findByText('Relatório de erros por linha')).toBeTruthy();
            expect(
                screen.getByText('Linha 2: CNPJ/CPF inválido (informe 11 ou 14 dígitos).'),
            ).toBeTruthy();
            expect(screen.getByText('1 criada(s)')).toBeTruthy();
            expect(screen.getByText('1 com erro')).toBeTruthy();
            expect(onClose).not.toHaveBeenCalled();
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('only lets the preview open after the name and CNPJ columns are mapped', async () => {
            render(<ImportCustomersModal isOpen onClose={vi.fn()} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const xlsxFile = await createSyntheticXlsxFile(
                [['Col A', 'Col B'], ['Empresa Sintética LTDA', '11.222.333/0001-81']],
                'sem-cabecalho-conhecido.xlsx',
            );
            fireEvent.change(input, { target: { files: [xlsxFile] } });
            fireEvent.click(screen.getByRole('button', { name: 'Ler Planilha' }));
            await screen.findByText('Mapeamento Manual de Colunas');

            fireEvent.change(screen.getByLabelText('Coluna para Razão Social / Nome'), { target: { value: 'Col A' } });
            expect(screen.getByRole('button', { name: 'Ver Prévia' })).toBeDisabled();
            fireEvent.change(screen.getByLabelText('Coluna para CNPJ'), { target: { value: 'Col B' } });
            expect(screen.getByRole('button', { name: 'Ver Prévia' })).toBeEnabled();
        });

        it('rejects files with more than 1,000 rows without calling importAccounts or fetch', async () => {
            render(<ImportCustomersModal isOpen onClose={vi.fn()} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const lines = ['Nome,CNPJ'];
            for (let i = 1; i <= 1001; i++) {
                lines.push(`Empresa ${i},12.345.678/0001-99`);
            }
            const bigCsv = new File([lines.join('\n')], 'acima-limite.csv', { type: 'text/csv' });

            fireEvent.change(input, { target: { files: [bigCsv] } });
            fireEvent.click(screen.getByRole('button', { name: 'Ler Planilha' }));

            await waitFor(() => {
                expect(mocks.toastError).toHaveBeenCalledWith(
                    'A importação permite no máximo 1000 contas por arquivo.',
                );
            });
            expect(mocks.importAccounts).not.toHaveBeenCalled();
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('rejects legacy .xls files with a clear Portuguese message and does not call any API', async () => {
            render(<ImportCustomersModal isOpen onClose={vi.fn()} />);
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            const legacyFile = new File(['legacy-biff'], 'contas-antigas.xls', {
                type: 'application/vnd.ms-excel',
            });

            fireEvent.change(input, { target: { files: [legacyFile] } });
            fireEvent.click(screen.getByRole('button', { name: 'Ler Planilha' }));

            await waitFor(() => {
                expect(mocks.toastError).toHaveBeenCalledWith(LEGACY_XLS_UNSUPPORTED_ERROR);
            });
            expect(mocks.importAccounts).not.toHaveBeenCalled();
            expect(fetchMock).not.toHaveBeenCalled();
        });
    });
});
