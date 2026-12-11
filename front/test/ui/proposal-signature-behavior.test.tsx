import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileText } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigToggle } from '@/components/proposals/ConfigToggle';
import { SignaturePad } from '@/components/proposals/signature/SignaturePad';
import { SignatureModal } from '@/components/proposals/signature/SignatureModal';

const mocks = vi.hoisted(() => ({
    toastError: vi.fn(),
    toastSuccess: vi.fn(),
}));

vi.mock('sonner', () => ({
    toast: {
        error: mocks.toastError,
        success: mocks.toastSuccess,
    },
}));

vi.mock('react-signature-canvas', () => ({
    default: React.forwardRef(function MockSignatureCanvas(_props: unknown, ref: React.Ref<unknown>) {
        React.useImperativeHandle(ref, () => ({
            isEmpty: () => false,
            clear: () => undefined,
            toDataURL: () => 'data:image/png;base64,syntheticSignature',
        }));
        return <canvas data-testid="mock-signature-canvas" />;
    }),
}));

describe('ConfigToggle behavior', () => {
    it('exposes an accessible checkbox and calls onChange with toggled state', async () => {
        const onChange = vi.fn();
        const user = userEvent.setup();

        render(
            <ConfigToggle
                label="Exibir hardware"
                description="Incluir página de equipamentos"
                icon={FileText}
                checked={false}
                onChange={onChange}
                color="primary"
            />,
        );

        const checkbox = screen.getByRole('checkbox');
        expect(checkbox).not.toBeChecked();

        await user.click(checkbox);
        expect(onChange).toHaveBeenCalledWith(true);
    });
});

describe('SignaturePad behavior', () => {
    it('supports accessible image upload and calls onSave with upload mode', async () => {
        const onSave = vi.fn();
        const user = userEvent.setup();

        render(<SignaturePad onSave={onSave} onCancel={vi.fn()} />);

        await user.click(screen.getByRole('button', { name: /Upload/i }));
        const input = screen.getByLabelText('Selecionar imagem da assinatura');
        expect(input).toHaveAttribute('type', 'file');

        const imageFile = new File(['png-bytes'], 'assinatura.png', { type: 'image/png' });
        fireEvent.change(input, { target: { files: [imageFile] } });

        await waitFor(() =>
            expect(screen.getByAltText('Uploaded signature')).toBeInTheDocument(),
        );

        await user.click(screen.getByRole('button', { name: /Confirmar Assinatura/i }));
        expect(onSave).toHaveBeenCalledWith(expect.stringMatching(/^data:image\/png;base64,/), 'upload');
    });
});

describe('SignatureModal behavior', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('keeps submit disabled until terms are agreed and signs through the public link', async () => {
        const token = 'a'.repeat(43);
        const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({
            ok: true, data: { signed_at: '2027-01-02T10:00:00.000Z', document_hash: 'b'.repeat(64), replayed: false },
        }));
        vi.stubGlobal('fetch', fetchMock);
        const user = userEvent.setup();

        render(
            <SignatureModal
                isOpen={true}
                onClose={vi.fn()}
                proposalToken={token}
                proposalTitle="Proposta Sintética #1"
                companyName="Cliente QA Ltda"
            />,
        );

        await user.click(screen.getByRole('button', { name: /Confirmar Assinatura/i }));

        const submitButton = screen.getByRole('button', { name: 'Assinar Proposta' });
        expect(submitButton).toBeDisabled();

        await user.type(screen.getByLabelText('Nome Completo *'), 'Maria Assinante');
        await user.type(screen.getByLabelText('Email *'), 'maria@example.invalid');
        await user.click(screen.getByRole('checkbox'));

        expect(submitButton).toBeEnabled();
        await user.click(submitButton);

        await waitFor(() =>
            expect(screen.getByText('Assinatura Confirmada!')).toBeInTheDocument(),
        );
        expect(fetchMock).toHaveBeenCalledWith(
            `/api/proposals/public/${token}/signature`,
            expect.objectContaining({ method: 'POST', credentials: 'omit' }),
        );
        expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
            signature_image: 'data:image/png;base64,syntheticSignature',
            signature_type: 'draw',
            signer_name: 'Maria Assinante',
            signer_email: 'maria@example.invalid',
            signer_company: 'Cliente QA Ltda',
            signer_title: '',
            agreed_to_terms: true,
        });
    });

    it('shows why the server refused the signature', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(
            { ok: false, error: { code: 'CRM_CONFLICT', message: 'Esta proposta não está mais disponível para assinatura.' } },
            { status: 409 },
        )));
        const user = userEvent.setup();
        render(<SignatureModal isOpen={true} onClose={vi.fn()} proposalToken={'a'.repeat(43)} proposalTitle="Proposta Sintética" />);
        await user.click(screen.getByRole('button', { name: /Confirmar Assinatura/i }));
        await user.type(screen.getByLabelText('Nome Completo *'), 'Maria Assinante');
        await user.type(screen.getByLabelText('Email *'), 'maria@example.invalid');
        await user.click(screen.getByRole('checkbox'));
        await user.click(screen.getByRole('button', { name: 'Assinar Proposta' }));
        await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Esta proposta não está mais disponível para assinatura.'));
        expect(screen.queryByText('Assinatura Confirmada!')).toBeNull();
    });
});
