import { CrmApiError } from '../contracts/api-rpc';
import type { ActorTransaction } from '../db/actor';

export interface PortfolioOwners {
    readonly fromProfileId: string;
    readonly toProfileId: string;
}
export interface PortfolioTransferRegistration {
    readonly domain: 'leads' | 'opportunities';
    readonly transferOpenRecords: (tx: ActorTransaction, owners: PortfolioOwners) => Promise<number>;
}

// Stories 5.4/6.1 add repository callbacks here: only open records, never won deals or commission beneficiaries.
const registrations: readonly PortfolioTransferRegistration[] = [];

export function createPortfolioTransfer(steps: readonly PortfolioTransferRegistration[] = registrations) {
    if (new Set(steps.map((step) => step.domain)).size !== steps.length) {
        throw new Error('Domínio de transferência de carteira registrado mais de uma vez.');
    }
    const registered = [...steps];
    return async (tx: ActorTransaction, owners: PortfolioOwners) => {
        const transfers: Array<{ domain: PortfolioTransferRegistration['domain']; count: number }> = [];
        for (const step of registered) {
            const count = await step.transferOpenRecords(tx, owners);
            if (!Number.isSafeInteger(count) || count < 0) throw new CrmApiError('CRM_INTERNAL');
            transfers.push({ domain: step.domain, count });
        }
        return transfers;
    };
}

export const transferPortfolio = createPortfolioTransfer();
