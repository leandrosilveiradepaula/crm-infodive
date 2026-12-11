import type { AcceptanceTermRequest } from '@crm/back/contracts/acceptance-term';
import { downloadFile } from './file-download';

export function downloadAcceptanceTerm(input: AcceptanceTermRequest): Promise<void> {
    return downloadFile('/api/delivery/acceptance-term', input, 'termo_aceite.pdf', 'Não foi possível gerar o termo de aceite.');
}
