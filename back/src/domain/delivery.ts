import type { AcceptanceChecklist } from '../contracts/acceptance-term';
import type { DeliveryStatus } from '../contracts/handover';

/** A saved checklist is completed only when every step is done; unchecking one reopens it. */
export function deliveryStatusAfterSave(checklist: AcceptanceChecklist): DeliveryStatus {
    return Object.values(checklist).every(Boolean) ? 'completed' : 'in_progress';
}
