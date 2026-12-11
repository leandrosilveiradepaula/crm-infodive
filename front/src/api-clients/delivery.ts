import type { DeliveryChecklist, DeliveryDetails, DeliveryTemplates, SaveDeliveryTemplateInput, UpdateDeliveryInput } from '@crm/back/contracts/handover';
import type { PresignedDownloadGrant } from '@crm/back/contracts/stored-file';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/delivery';

export function getDeliveryChecklist(orderId: string) {
    return callDomainApi<DeliveryDetails>(ENDPOINT, 'getDeliveryChecklist', [orderId]);
}

export function createDeliveryChecklist(orderId: string, responsibleId: string) {
    return callDomainApi<DeliveryChecklist>(ENDPOINT, 'createDeliveryChecklist', [orderId, { responsible_id: responsibleId }]);
}

export function updateDeliveryChecklist(orderId: string, input: UpdateDeliveryInput) {
    return callDomainApi<DeliveryChecklist>(ENDPOINT, 'updateDeliveryChecklist', [orderId, input]);
}

export function issueAcceptanceTerm(orderId: string, revision: number) {
    return callDomainApi<DeliveryChecklist>(ENDPOINT, 'issueAcceptanceTerm', [orderId, revision]);
}

export async function downloadAcceptanceTerm(orderId: string): Promise<void> {
    const grant = await callDomainApi<PresignedDownloadGrant>(ENDPOINT, 'getAcceptanceTermDownload', [orderId]);
    const link = document.createElement('a');
    link.href = grant.download_url;
    link.download = 'termo_aceite.pdf';
    link.click();
}

export function listDeliveryTemplates() {
    return callDomainApi<DeliveryTemplates>(ENDPOINT, 'listDeliveryTemplates', []);
}

export function saveDeliveryTemplate(input: SaveDeliveryTemplateInput) {
    return callDomainApi<DeliveryTemplates>(ENDPOINT, 'saveDeliveryTemplate', [input]);
}
