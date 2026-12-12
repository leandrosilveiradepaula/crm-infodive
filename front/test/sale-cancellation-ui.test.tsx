import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CancelSaleModal } from '@/components/pipeline/CancelSaleModal';
import { SaleCancellationSetting } from '@/components/settings/SaleCancellationSetting';

const mocks = vi.hoisted(() => ({ setSaleCancellation: vi.fn() }));
vi.mock('@/api-clients/settings', () => ({ setSaleCancellation: mocks.setSaleCancellation }));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));

describe('sale cancellation dialog (FR-43, D2)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('asks for a non-blank reason before it confirms, and sends it trimmed', async () => {
        const user = userEvent.setup(); const onConfirm = vi.fn();
        render(<CancelSaleModal title="Projeto Sintético" onClose={vi.fn()} onConfirm={onConfirm} />);
        const confirm = screen.getByRole('button', { name: 'Cancelar venda' });
        expect(confirm).toBeDisabled();
        await user.type(screen.getByLabelText('Motivo do cancelamento'), '   ');
        expect(confirm).toBeDisabled();
        await user.clear(screen.getByLabelText('Motivo do cancelamento'));
        await user.type(screen.getByLabelText('Motivo do cancelamento'), ' Marcada por engano ');
        await user.click(confirm);
        expect(onConfirm).toHaveBeenCalledExactlyOnceWith('Marcada por engano');
    });

    it('shows the server message and keeps the dialog open', () => {
        render(<CancelSaleModal title="Projeto Sintético" error="Venda que o cliente já pagou, mesmo em parte, não pode ser cancelada." onClose={vi.fn()} onConfirm={vi.fn()} />);
        expect(screen.getByRole('alert')).toHaveTextContent('Venda que o cliente já pagou, mesmo em parte, não pode ser cancelada.');
        expect(screen.getByRole('dialog', { name: 'Cancelar venda' })).toBeInTheDocument();
    });
});

describe('sale cancellation setting (FR-43, D2)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('turns the option on through the server and shows the saved state', async () => {
        const user = userEvent.setup();
        mocks.setSaleCancellation.mockResolvedValue({ allow_sale_cancellation: true });
        render(<SaleCancellationSetting initialEnabled={false} />);
        const toggle = screen.getByRole('switch', { name: /Permitir que o Admin cancele venda ganha/ });
        expect(toggle).toHaveAttribute('aria-checked', 'false');
        await user.click(toggle);
        expect(mocks.setSaleCancellation).toHaveBeenCalledExactlyOnceWith(true);
        expect(await screen.findByRole('switch', { name: /Permitir que o Admin cancele venda ganha/ })).toHaveAttribute('aria-checked', 'true');
    });

    it('shows the failure and keeps the previous state when the server refuses', async () => {
        const user = userEvent.setup();
        mocks.setSaleCancellation.mockRejectedValue(new Error('Só o Admin pode cancelar venda.'));
        render(<SaleCancellationSetting initialEnabled={false} />);
        await user.click(screen.getByRole('switch', { name: /Permitir que o Admin cancele venda ganha/ }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Só o Admin pode cancelar venda.');
        expect(screen.getByRole('switch', { name: /Permitir que o Admin cancele venda ganha/ })).toHaveAttribute('aria-checked', 'false');
    });
});
