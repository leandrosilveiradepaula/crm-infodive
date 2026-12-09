import { describe, expect, it } from 'vitest';
import {
    automationSummary,
    automationTriggerLabel,
    automationActionLabel,
    requireConfirmedAutomationMutation,
} from '../src/components/automations/automation-presentation';

describe('Automation workspace presentation helpers', () => {
    it('uses actual persisted execution counts and distinguishes no runs from zero success', () => {
        expect(automationSummary([])).toEqual({ active: 0, inactive: 0, executions: 0, successRate: null });
        expect(automationSummary([{ enabled: false, executionCount: 0, successCount: 0 }])).toEqual({
            active: 0,
            inactive: 1,
            executions: 0,
            successRate: null,
        });
        expect(automationSummary([{ enabled: true, executionCount: 5, successCount: 0 }]).successRate).toBe(0);
        expect(
            automationSummary([
                { enabled: true, executionCount: 2, successCount: 2 },
                { enabled: false, executionCount: 8, successCount: 3 },
            ]),
        ).toEqual({ active: 1, inactive: 1, executions: 10, successRate: 50 });
    });

    it('excludes condition skips from the success rate without hiding total history', () => {
        expect(
            automationSummary([{ enabled: true, executionCount: 5, successCount: 2, skippedCount: 2 }]),
        ).toMatchObject({ executions: 5, successRate: (2 / 3) * 100 });
        expect(
            automationSummary([{ enabled: true, executionCount: 3, successCount: 0, skippedCount: 3 }]),
        ).toMatchObject({ executions: 3, successRate: null });
    });

    it('rejects an unconfirmed server mutation, even when the promise resolves', () => {
        expect(() => requireConfirmedAutomationMutation({ success: true })).not.toThrow();
        expect(() => requireConfirmedAutomationMutation({ success: false })).toThrow();
        expect(() => requireConfirmedAutomationMutation(undefined)).toThrow();
    });

    it('translates supported action and trigger IDs and formats unknown identifiers safely', () => {
        expect(automationTriggerLabel('deal_created')).toBe('Oportunidade criada');
        expect(automationTriggerLabel('deal_moved')).toBe('Oportunidade movida');
        expect(automationActionLabel('create_task')).toBe('Criar tarefa');
        expect(automationTriggerLabel('legacy_trigger')).toBe('legacy trigger');
        expect(automationActionLabel('custom_future_action')).toBe('custom future action');
    });
});
