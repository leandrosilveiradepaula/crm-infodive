import { CrmApiError } from '../contracts/api-rpc';
import { ingramOrderRequestSchema } from '../contracts/order';
import { requireRequestActor } from '../lib/request-actor';
import { createDistributorOrderService } from '../services/DistributorOrderService';
import { fileResponse, handleFileRequest } from './file-response';

export function createIngramOrderApi(deps: {
    requestActor?: typeof requireRequestActor;
    service?: ReturnType<typeof createDistributorOrderService>;
} = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createDistributorOrderService();
    return (request: Request) => handleFileRequest('api.sales.ingram_order', async () => {
        const actor = await requestActor();
        const parsed = ingramOrderRequestSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) throw new CrmApiError('CRM_VALIDATION');
        const { buffer, fileName } = await service.generate(actor, parsed.data.order_id, parsed.data.ingram_billing);
        return fileResponse(buffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', fileName);
    });
}

export const handleIngramOrderApi = createIngramOrderApi();
