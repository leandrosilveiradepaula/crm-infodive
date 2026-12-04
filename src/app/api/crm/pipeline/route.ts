import { handlePipelineApi } from '@/api/pipeline';
import { runWithNextContext } from '@/lib/next-request-adapter';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return runWithNextContext(() => handlePipelineApi(request), request);
}
