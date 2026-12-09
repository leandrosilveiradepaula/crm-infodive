import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Automation } from '@/types/automation';
import { AutomationHistorySheet } from '@/components/automations/HistorySheet';
import { NewAutomationModal } from '@/components/automations/NewAutomationModal';

const mocks = vi.hoisted(() => ({
    getAutomationHistory: vi.fn(),
}));

vi.mock('@/api-clients/automations', () => ({
    getAutomationHistory: mocks.getAutomationHistory,
}));

function makeAutomation(overrides: Partial<Automation> = {}): Automation {
    return {
        id: 'auto-1',
        name: 'Criar tarefa ao mover oportunidade',
        description: 'Fluxo de acompanhamento',
        category: 'followup',
        enabled: true,
        trigger: { type: 'deal_moved', config: {} },
        conditions: [],
        actions: [{ type: 'create_task', config: { title: 'Fazer follow-up', priority: 'medium', dueDays: 2 } }],
        executionCount: 0,
        successCount: 0,
        failureCount: 0,
        skippedCount: 0,
        revision: 'rev-1',
        ...overrides,
    };
}

describe('AutomationHistorySheet behavior', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('loads real execution history and displays an honest empty state when there are no runs', async () => {
        const automation = makeAutomation();
        mocks.getAutomationHistory.mockResolvedValueOnce({
            automation,
            history: [],
        });

        render(
            <AutomationHistorySheet
                automation={automation}
                open={true}
                onOpenChange={vi.fn()}
            />,
        );

        await waitFor(() =>
            expect(screen.getByText('Nenhuma execução registrada.')).toBeInTheDocument(),
        );
        expect(mocks.getAutomationHistory).toHaveBeenCalledWith('auto-1');
        expect(screen.getByText('—')).toBeInTheDocument();
    });

    it('renders persisted execution entries and reports errors honestly via role="alert"', async () => {
        const automation = makeAutomation({ executionCount: 1, successCount: 1 });
        mocks.getAutomationHistory.mockResolvedValueOnce({
            automation,
            history: [
                {
                    id: 'run-1',
                    status: 'success',
                    trigger: 'deal_moved',
                    executedAt: '2026-05-10T14:00:00Z',
                    actionCount: 1,
                },
            ],
        });

        const { unmount } = render(
            <AutomationHistorySheet
                automation={automation}
                open={true}
                onOpenChange={vi.fn()}
            />,
        );

        await waitFor(() => expect(screen.getByText('Concluída')).toBeInTheDocument());
        expect(screen.getByText('1 tarefa(s) criada(s)')).toBeInTheDocument();
        unmount();

        mocks.getAutomationHistory.mockRejectedValueOnce(new Error('Falha de rede'));
        render(
            <AutomationHistorySheet
                automation={makeAutomation({ id: 'auto-2' })}
                open={true}
                onOpenChange={vi.fn()}
            />,
        );

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent(
                'Não foi possível consultar o histórico.',
            ),
        );
    });
});

describe('NewAutomationModal behavior', () => {
    it('saves new automations paused, omits legacy triggers/actions, preserves revision, and does not mutate initialData', async () => {
        const initialAction = {
            type: 'create_task' as const,
            config: { title: 'Tarefa original', priority: 'medium' as const, dueDays: 1 },
        };
        const initialData: Partial<Automation> = {
            id: 'auto-edit-1',
            name: 'Fluxo editável',
            revision: 'rev-42',
            enabled: true,
            trigger: { type: 'deal_created', config: {} },
            actions: [initialAction],
        };
        const onSave = vi.fn().mockResolvedValueOnce(undefined);
        const onClose = vi.fn();
        const user = userEvent.setup();

        render(
            <NewAutomationModal
                onClose={onClose}
                onSave={onSave}
                initialData={initialData}
            />,
        );

        // Step 1 -> Step 2
        await user.click(screen.getByRole('button', { name: /Próximo/i }));
        expect(screen.queryByText(/Oportunidade estagnada/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/Revisão diária/i)).not.toBeInTheDocument();
        expect(screen.queryByLabelText(/Horário diário/i)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Oportunidade Criada/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Oportunidade Movida/i })).toBeInTheDocument();

        // Step 2 -> Step 3
        await user.click(screen.getByRole('button', { name: /Próximo/i }));
        expect(screen.queryByText(/Enviar e-mail/i)).not.toBeInTheDocument();
        expect(screen.getByText(/O fluxo será salvo pausado/i)).toBeInTheDocument();

        const titleInput = screen.getByLabelText('Assunto ou título da ação 1');
        await user.clear(titleInput);
        await user.type(titleInput, 'Tarefa atualizada');

        // Editing must not mutate initialData in place
        expect(initialAction.config.title).toBe('Tarefa original');

        await user.click(screen.getByRole('button', { name: /Salvar alterações/i }));

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                id: 'auto-edit-1',
                revision: 'rev-42',
                enabled: false,
                actions: [
                    expect.objectContaining({
                        type: 'create_task',
                        config: expect.objectContaining({ title: 'Tarefa atualizada' }),
                    }),
                ],
            }),
        );
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('keeps the dialog open and shows role="alert" when onSave rejects', async () => {
        const onSave = vi.fn().mockRejectedValueOnce(new Error('Conflito de revisão.'));
        const onClose = vi.fn();
        const user = userEvent.setup();

        render(
            <NewAutomationModal
                onClose={onClose}
                onSave={onSave}
                initialData={{
                    name: 'Fluxo com erro',
                    trigger: { type: 'deal_created', config: {} },
                    actions: [{ type: 'create_task', config: { title: 'Revisar deal' } }],
                }}
            />,
        );

        await user.click(screen.getByRole('button', { name: /Próximo/i }));
        await user.click(screen.getByRole('button', { name: /Próximo/i }));
        await user.click(screen.getByRole('button', { name: /Salvar fluxo/i }));

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent('Conflito de revisão.'),
        );
        expect(onClose).not.toHaveBeenCalled();
    });
});
