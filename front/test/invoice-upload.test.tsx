// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { OrderRecord } from '@crm/back/contracts/order';
import { InvoiceUploadModal } from '@/components/sales/InvoiceUploadModal';

const api = vi.hoisted(() => ({ uploadInvoice: vi.fn(), attachInvoice: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('@/api-clients/sales', () => api);
vi.mock('sonner', () => ({ toast }));

const order = { id: 'synthetic-order', revision: 4 } as OrderRecord;
const preview = {
    file_id: 'synthetic-file', number: '45001', issued_on: '2026-12-01', total_cents: 100_000, issuer: 'Emitente Sintético',
    installments: [{ due_date: '2027-01-15', amount_cents: 33_334 }, { due_date: '2027-02-15', amount_cents: 66_666 }],
};
const onSuccess = vi.fn(async () => {});
const onOpenChange = vi.fn();

function selectFile(name = 'nfe.xml') {
    const file = new File(['<synthetic/>'], name);
    fireEvent.change(screen.getByLabelText('Arquivo da nota fiscal'), { target: { files: [file] } });
    return file;
}

beforeEach(() => {
    vi.clearAllMocks();
    api.uploadInvoice.mockResolvedValue(preview);
    api.attachInvoice.mockResolvedValue(order);
});
afterEach(cleanup);

describe('invoice upload (FR-22)', () => {
    const open = () => render(<InvoiceUploadModal order={order} onOpenChange={onOpenChange} onSuccess={onSuccess} />);

    it('shows what was read and attaches it only after the confirmation', async () => {
        open();
        const file = selectFile();
        fireEvent.click(screen.getByRole('button', { name: 'Analisar XML/PDF' }));

        expect(await screen.findByText('45001')).toBeTruthy();
        expect(screen.getByText('01/12/2026')).toBeTruthy();
        expect(screen.getByText('15/01/2027')).toBeTruthy();
        expect(api.uploadInvoice).toHaveBeenCalledWith('synthetic-order', file);
        expect(api.attachInvoice).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar NF' }));
        await waitFor(() => expect(onSuccess).toHaveBeenCalled());
        expect(api.attachInvoice).toHaveBeenCalledWith('synthetic-order', { revision: 4, file_id: 'synthetic-file' });
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('shows the reason the file could not be read', async () => {
        api.uploadInvoice.mockRejectedValue(new Error('XML inválido ou incompleto.'));
        open();
        selectFile();
        fireEvent.click(screen.getByRole('button', { name: 'Analisar XML/PDF' }));

        expect((await screen.findByRole('alert')).textContent).toBe('XML inválido ou incompleto.');
        expect(screen.queryByRole('button', { name: 'Confirmar e salvar NF' })).toBeNull();
    });

    it('stays open and reports no success when attaching fails', async () => {
        api.attachInvoice.mockRejectedValue(new Error('O Pedido já possui nota fiscal.'));
        open();
        selectFile();
        fireEvent.click(screen.getByRole('button', { name: 'Analisar XML/PDF' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Confirmar e salvar NF' }));

        expect((await screen.findByRole('alert')).textContent).toBe('O Pedido já possui nota fiscal.');
        expect(onSuccess).not.toHaveBeenCalled();
        expect(toast.success).not.toHaveBeenCalled();
    });

    it('refuses a file that is neither XML nor PDF', () => {
        open();
        selectFile('nota.txt');
        expect(screen.getByRole('alert').textContent).toBe('Selecione XML de NF-e ou DANFE PDF.');
        expect(screen.queryByRole('button', { name: 'Analisar XML/PDF' })).toBeNull();
    });
});
