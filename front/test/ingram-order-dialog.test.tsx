import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { IngramOrderDialog } from '../src/components/sales/IngramOrderDialog';
import { downloadIngramOrder } from '../src/api-clients/sales';

vi.mock('../src/api-clients/sales', () => ({ downloadIngramOrder: vi.fn() }));

describe('escolha de faturamento Ingram', () => {
    it('só baixa depois da escolha e envia a opção escolhida', async () => {
        vi.mocked(downloadIngramOrder).mockResolvedValue(undefined);
        const close = vi.fn();
        render(<IngramOrderDialog orderId="pedido-teste" onClose={close} />);
        const download = screen.getByRole('button', { name: 'Baixar Excel' });
        expect(download).toBeDisabled();
        fireEvent.change(screen.getByLabelText('Faturamento Ingram'), { target: { value: 'usuario_final' } });
        fireEvent.click(download);
        await waitFor(() => expect(close).toHaveBeenCalledOnce());
        expect(downloadIngramOrder).toHaveBeenCalledWith('pedido-teste', 'usuario_final');
    });
});
