import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { automationSummary, automationTriggerLabel, automationActionLabel, requireConfirmedAutomationMutation } from '../src/components/automations/automation-presentation';

const frontDir = resolve(__dirname, '..');
const repoRoot = resolve(__dirname, '../..');
const read = (path: string) =>
    readFileSync(path.startsWith('test/e2e/') ? resolve(repoRoot, path) : resolve(frontDir, path), 'utf8');

describe('Automation workspace after Design System integration', () => {
    it('uses actual persisted execution counts and distinguishes no runs from zero success', () => {
        expect(automationSummary([])).toEqual({ active: 0, inactive: 0, executions: 0, successRate: null });
        expect(automationSummary([{ enabled: false, executionCount: 0, successCount: 0 }])).toEqual({ active: 0, inactive: 1, executions: 0, successRate: null });
        expect(automationSummary([{ enabled: true, executionCount: 5, successCount: 0 }]).successRate).toBe(0);
        expect(automationSummary([
            { enabled: true, executionCount: 2, successCount: 2 },
            { enabled: false, executionCount: 8, successCount: 3 },
        ])).toEqual({ active: 1, inactive: 1, executions: 10, successRate: 50 });
    });
    it('excludes condition skips from the success rate without hiding total history',()=>{
        expect(automationSummary([{enabled:true,executionCount:5,successCount:2,skippedCount:2}])).toMatchObject({executions:5,successRate:2/3*100});
        expect(automationSummary([{enabled:true,executionCount:3,successCount:0,skippedCount:3}])).toMatchObject({executions:3,successRate:null});
    });
    it('rejects an unconfirmed server mutation, even when the promise resolves', () => {
        expect(() => requireConfirmedAutomationMutation({ success: true })).not.toThrow();
        expect(() => requireConfirmedAutomationMutation({ success: false })).toThrow();
        expect(() => requireConfirmedAutomationMutation(undefined)).toThrow();
    });
    it('never presents invented history or confirms an unverified execution', () => {
        const history = read('src/components/automations/HistorySheet.tsx');
        const page = read('src/app/(dashboard)/automations/client-page.tsx');
        const wizard = read('src/components/automations/NewAutomationModal.tsx');
        expect(history).toContain('getAutomationHistory(automation.id)');
        expect(history).toContain('Nenhuma execução registrada.');
        expect(history).toContain('data.history.map');
        expect(history).toContain("summary.successRate === null ? '—'");
        expect(history).not.toContain('cliente@email.com');
        expect(history).not.toContain('TIMEOUT');
        expect(history).not.toContain('Configurar Notificações de Erro');
        expect(page).toContain('requireConfirmedAutomationMutation(result)');
        expect(page).toContain('await toggleAutomation(automation.id, enabled, automation.revision)');
        expect(page).toContain('confirmedRule(result)');
        expect(page).toContain('await deleteAutomation(automation.id,automation.revision)');
        expect(page).toContain('await createAutomation(copy)');
        expect(wizard).toContain('setSaveError(error instanceof Error');
        expect(wizard).toContain('role="alert"');
        expect(wizard).toContain('O fluxo será salvo pausado');
        expect(wizard).not.toContain("id: 'send_email'");
        expect(wizard).not.toContain("id: 'deal_stagnant'");
    });
    it('translates known action and trigger IDs without changing persisted identifiers', () => {
        expect(automationTriggerLabel('deal_stagnant')).toBe('Oportunidade estagnada');
        expect(automationActionLabel('send_email')).toBe('Enviar e-mail');
        expect(automationActionLabel('create_task')).toBe('Criar tarefa');
        expect(automationActionLabel('custom_future_action')).toBe('custom future action');
    });
    it('keeps a single directly accessible model library and distinct list and draft inputs', () => {
        const page = read('src/app/(dashboard)/automations/client-page.tsx');
        expect(page).toContain('aria-label="Biblioteca de receitas"');
        expect(page).toContain('href="#automation-modelos"');
        expect(page).toContain('value={builderPrompt}');
        expect(page).toContain('value={searchTerm}');
        expect(page).not.toContain('setShowGallery');
        expect(page).not.toContain('42h');
        expect(page).not.toContain('Gerar com IA');
        expect(page.indexOf('Fluxos de trabalho')).toBeLessThan(page.indexOf('Biblioteca de modelos'));
        expect(page).toContain('await createAutomation(automation)');
        expect(page).toContain('await updateAutomation(automation.id, automation)');
    });
    it('isolates the dashboard shell for both automation dialogs and verifies actual focus restoration', () => {
        const wizard = read('src/components/automations/NewAutomationModal.tsx');
        const history = read('src/components/automations/HistorySheet.tsx');
        const runner = read('test/e2e/run-authenticated-smoke.mjs');
        expect(wizard).toContain('useDialogBackgroundInert(true)');
        expect(history).toContain('useDialogBackgroundInert(open && Boolean(automation))');
        expect(runner).toContain('await assertAutomationDialogIsolation(page, editor)');
        expect(runner).toContain('await assertAutomationDialogIsolation(page, historyDialog)');
        expect(runner).toContain('AUTOMATION_BACKGROUND_FOCUS_ACCEPTED');
        expect(runner).toContain('AUTOMATION_HISTORY_DIALOG_CLIPPING');
    });
    it('uses the shared dialog and keeps edits non-mutating until explicit save', () => {
        const wizard = read('src/components/automations/NewAutomationModal.tsx');
        expect(wizard).toContain("from '@/components/ui/dialog'");
        expect(wizard).toContain('onCloseAutoFocus=');
        expect(wizard).toContain('htmlFor="automation-name"');
        expect(wizard).toContain('aria-pressed={action.type === type.id}');
        expect(wizard).toContain('enabled: false');
        expect(wizard).toContain('revision: initialData?.revision');
        expect(wizard).toContain('newActions[idx] = { ...newActions[idx], type: type.id };');
        expect(wizard).toContain('config: { ...newActions[idx].config, title: e.target.value }');
        expect(wizard).not.toContain('newActions[idx].config.title =');
        expect(wizard).toContain('await onSave({');
    });
});
