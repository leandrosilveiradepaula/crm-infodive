import { DEFAULT_DELIVERY_STEPS, deliveryTypeSchema, type DeliveryChecks, type DeliveryStatus,
    type DeliveryStep, type DeliveryTemplates, type DeliveryType } from '../contracts/handover';

export function presentDeliveryTemplates(rows: ReadonlyArray<{ sale_type: DeliveryType; labels: string[]; revision: number }>): DeliveryTemplates {
    const getTemplate = (type: DeliveryType) => {
        const saved = rows.find(row => row.sale_type === type);
        return { labels: saved?.labels ?? DEFAULT_DELIVERY_STEPS.map(step => step.label), revision: saved?.revision ?? 0 };
    };
    return { hardware: getTemplate('hardware'), software: getTemplate('software'), services: getTemplate('services') };
}

function deliveryTypeFor(category: string | null): DeliveryType {
    switch (category?.trim().toLocaleLowerCase('pt-BR')) {
        case 'software':
        case 'licenciamento':
            return 'software';
        case 'serviço':
        case 'serviços':
        case 'services':
            return 'services';
        default:
            return 'hardware';
    }
}

export function buildDeliverySteps(categories: ReadonlyArray<string | null>, templates: DeliveryTemplates): DeliveryStep[] {
    const types = new Set(categories.length ? categories.map(deliveryTypeFor) : ['hardware']);
    const labels = new Map<string, string>();
    for (const type of deliveryTypeSchema.options) {
        if (!types.has(type)) continue;
        for (const label of templates[type].labels) {
            const normalized = label.toLocaleLowerCase('pt-BR');
            if (!labels.has(normalized)) labels.set(normalized, label);
        }
    }
    return Array.from(labels.values(), (label, index) => ({
        label, key: DEFAULT_DELIVERY_STEPS.find(step => step.label === label)?.key ?? `step_${index + 1}`,
    }));
}

/** A saved checklist is completed only when every step is done; unchecking one reopens it. */
export function deliveryStatusAfterSave(checklist: DeliveryChecks): DeliveryStatus {
    return Object.values(checklist).every(Boolean) ? 'completed' : 'in_progress';
}
