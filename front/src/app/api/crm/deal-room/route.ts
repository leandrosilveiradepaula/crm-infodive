import { handleDealRoomApi } from '@crm/back/api/deal-room';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleDealRoomApi(request));
}
