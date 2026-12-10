import type { OrderInstallmentRecord } from '../contracts/order';

type InstallmentStatus = OrderInstallmentRecord['status'];

/** The status follows only from how much was received (FR-23). */
export function installmentStatus(amountCents: number, receivedCents: number): InstallmentStatus {
    if (receivedCents === 0) return 'pending';
    return receivedCents < amountCents ? 'partial' : 'paid';
}
