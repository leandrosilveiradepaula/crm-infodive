import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ push: vi.fn(), save: vi.fn(), download: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock('@/api-clients/proposals', () => ({ saveProposal: mocks.save, downloadProposalExport: mocks.download }));

import { useProposalSave } from '@/components/proposals/editor/useProposalSave';

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const params = {
    deal: { id: 'deal-1' },
    proposal: null,
    activeSections: [{ id: 'cover' }],
    setGenerating: vi.fn(),
    state: { editableTexts: {}, config: {}, aiSummary: '', objectives: [], simplifiedProductNames: {}, softwareHighlights: [], benefitTiles: [] },
} as unknown as Parameters<typeof useProposalSave>[0];

const saved = { id: 'proposal-1', revision: 1, number: 'PROP-2026-0001', current_version: 1 };

describe('Exporting from the Proposal editor (Story 7.2)', () => {
    it.each(['pdf', 'docx', 'pptx'] as const)('saves the version first and downloads it as %s', async (format) => {
        mocks.save.mockResolvedValue(saved);
        const { result } = renderHook(() => useProposalSave(params));
        await act(() => result.current.handleExport(format));
        expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ mode: 'create', deal_id: 'deal-1' }));
        expect(mocks.download).toHaveBeenCalledWith('proposal-1', 1, format, 'PROP-2026-0001');
        expect(mocks.success).toHaveBeenCalled();
    });

    it('says the version was saved when only the file fails', async () => {
        mocks.save.mockResolvedValue(saved);
        mocks.download.mockRejectedValue(new Error('indisponível'));
        const { result } = renderHook(() => useProposalSave(params));
        await act(() => result.current.handleExport('docx'));
        expect(mocks.error).toHaveBeenCalledWith('PROP-2026-0001 foi salva, mas a exportação falhou: indisponível');
        expect(mocks.success).not.toHaveBeenCalled();
    });

    it('downloads nothing when the save is refused', async () => {
        mocks.save.mockRejectedValue(new Error('A oportunidade está encerrada.'));
        const { result } = renderHook(() => useProposalSave(params));
        await act(() => result.current.handleExport('pptx'));
        expect(mocks.download).not.toHaveBeenCalled();
        expect(mocks.error).toHaveBeenCalledWith('A oportunidade está encerrada.');
    });
});
