import { z } from "zod";

export const DEFAULT_ALERT_THRESHOLDS = {
    order_invoice_alert_days: 3,
    order_invoice_high_alert_days: 7,
    order_delivery_alert_days: 5,
    order_inactivity_alert_days: 10,
    opportunity_stagnation_days: 14,
} as const;

const alertDays = z.number().int().min(1).max(365);

export const alertThresholdFields = z.strictObject({
    order_invoice_alert_days: alertDays,
    order_invoice_high_alert_days: alertDays,
    order_delivery_alert_days: alertDays,
    order_inactivity_alert_days: alertDays,
    opportunity_stagnation_days: alertDays,
});

export const alertThresholdSchema = alertThresholdFields.refine(
    (input) => input.order_invoice_high_alert_days >= input.order_invoice_alert_days,
    { path: ["order_invoice_high_alert_days"], message: "O prazo do alerta alto deve ser igual ou maior que o prazo do alerta de faturamento." },
);

export type AlertThresholds = z.infer<typeof alertThresholdSchema>;
