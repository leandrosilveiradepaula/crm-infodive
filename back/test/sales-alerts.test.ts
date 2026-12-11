import { describe, expect, it } from 'vitest';
import salesAlertsFixture from '../../test/fixtures/characterization/commission/sales-alerts.cases.json';
import { DEFAULT_ALERT_THRESHOLDS } from '../src/contracts/alert-thresholds';
import { calculateSalesAlerts } from '../src/domain/sales-alerts';
import type { SalesAlertOrderInput } from '../src/contracts/sales-alerts';

const now = new Date(salesAlertsFixture.referenceNow);
const DAY_MS = 24 * 60 * 60 * 1000;
const order: SalesAlertOrderInput = {
    id: 'synthetic-order', status: 'pedido_gerado', created_at: now.toISOString(),
};

describe('FR-24 pure order alerts', () => {
    it.each(salesAlertsFixture.cases)('preserves Story 1.3: $name', ({ order: fixture, expectedAlerts }) => {
        expect(calculateSalesAlerts([{
            ...fixture,
            deal: { title: fixture.dealTitle, customer: { name: fixture.customerName } },
        }], now)).toEqual(expectedAlerts);
    });

    it.each([
        ['pedido_gerado', 3, 'faturamento_atrasado'],
        ['nf_emitida', 5, 'entrega_pendente'],
        ['entregue', 10, 'inatividade'],
    ])('checks the exact %s threshold at %i elapsed days', (status, days, type) => {
        const input = { ...order, status, updated_at: new Date(now.getTime() - Number(days) * DAY_MS).toISOString() };
        expect(calculateSalesAlerts([input], new Date(now.getTime() - 1))).toEqual([]);
        expect(calculateSalesAlerts([input], now)).toMatchObject([{ type, days }]);
    });

    it('raises invoice severity only after eight whole days', () => {
        const input = { ...order, updated_at: new Date(now.getTime() - 8 * DAY_MS).toISOString() };
        expect(calculateSalesAlerts([input], new Date(now.getTime() - 1))).toMatchObject([{ severity: 'medium', days: 7 }]);
        expect(calculateSalesAlerts([input], now)).toMatchObject([{ severity: 'high', days: 8 }]);
    });

    it.each(['pending', 'overdue', 'partial'])('compares the due instant strictly for %s installments', (status) => {
        const input = { ...order, installments: [{ status, due_date: now.toISOString() }] };
        expect(calculateSalesAlerts([input], now)).toEqual([]);
        expect(calculateSalesAlerts([input], new Date(now.getTime() + 1))).toMatchObject([{ type: 'pagamento_atrasado' }]);
    });

    it("applies all configured order thresholds independently of the defaults", () => {
        const thresholds = {
            ...DEFAULT_ALERT_THRESHOLDS, order_invoice_alert_days: 2,
            order_invoice_high_alert_days: 3, order_delivery_alert_days: 4, order_inactivity_alert_days: 6,
        };
        const cases = [
            { status: "pedido_gerado", days: 2, alert: "faturamento_atrasado", severity: "medium" },
            { status: "pedido_gerado", days: 4, alert: "faturamento_atrasado", severity: "high" },
            { status: "nf_emitida", days: 4, alert: "entrega_pendente", severity: "medium" },
            { status: "entregue", days: 6, alert: "inatividade", severity: "low" },
        ];
        for (const { status, days, alert, severity } of cases) {
            const input = { ...order, status, updated_at: new Date(now.getTime() - days * DAY_MS).toISOString() };
            expect(calculateSalesAlerts([input], now, thresholds)).toMatchObject([{ type: alert, severity, days }]);
        }
    });

    it('uses creation only when there is no update, including null legacy timestamps', () => {
        const input = { ...order, created_at: new Date(now.getTime() - 3 * DAY_MS).toISOString() };
        expect(calculateSalesAlerts([input], now)).toMatchObject([{ days: 3 }]);
        expect(calculateSalesAlerts([{ ...input, updated_at: null }], now)).toMatchObject([{ days: 3 }]);
        expect(calculateSalesAlerts([{ ...input, updated_at: now.toISOString() }], now)).toEqual([]);
    });

    it('uses elapsed instants across timezone offsets and ignores future activity', () => {
        expect(calculateSalesAlerts([{ ...order, created_at: '2026-06-12T09:00:00-03:00' }], now))
            .toMatchObject([{ days: 3 }]);
        expect(calculateSalesAlerts([{ ...order, created_at: '2026-06-16T12:00:00Z' }], now)).toEqual([]);
    });

    it('is deterministic without mutating frozen inputs or the supplied clock', () => {
        const input = Object.freeze({ ...order, created_at: '2026-06-01T12:00:00Z' });
        const orders = Object.freeze([input]);
        const instant = now.getTime();
        expect(calculateSalesAlerts(orders, now)).toEqual(calculateSalesAlerts(orders, now));
        expect(now.getTime()).toBe(instant);
        expect(calculateSalesAlerts([], now)).toEqual([]);
    });
});
