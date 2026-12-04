import { handleDealRoomApi } from '@/api/deal-room';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handleDealRoomApi(request));
}
