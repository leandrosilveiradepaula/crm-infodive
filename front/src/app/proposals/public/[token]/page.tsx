'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import type { PublicProposal } from '@crm/back/contracts/public-proposal';
import { readPublicProposal } from '@/api-clients/public-proposal';
import { RpcClientError } from '@/api-clients/rpc-client';
import { LinkUnavailable } from '@/components/proposals/LinkUnavailable';
import { PublicProposalView } from '@/components/proposals/PublicProposalView';

type Result =
    | { status: 'ready'; proposal: PublicProposal }
    | { status: 'failed'; title: string; message: string };

function failure(error: unknown): Result {
    const code = error instanceof RpcClientError ? error.code : null;
    if (code === 'CRM_NOT_FOUND') return { status: 'failed', title: 'Link indisponível', message: (error as Error).message };
    if (code === 'CRM_RATE_LIMITED') return { status: 'failed', title: 'Muitos acessos', message: (error as Error).message };
    return { status: 'failed', title: 'Não foi possível abrir a proposta', message: 'Tente novamente em alguns minutos.' };
}

export default function PublicProposalPage() {
    const token = useParams()?.token as string;
    // Keyed by token, so an answer to another link is never shown.
    const [loaded, setLoaded] = useState<{ token: string; result: Result } | null>(null);

    useEffect(() => {
        if (!token) return;
        const controller = new AbortController();
        const show = (result: Result) => { if (!controller.signal.aborted) setLoaded({ token, result }); };
        readPublicProposal(token, controller.signal)
            .then((proposal) => show({ status: 'ready', proposal }))
            .catch((error: unknown) => show(failure(error)));
        return () => controller.abort();
    }, [token]);

    if (loaded?.token !== token) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-surface-highlight">
                <div role="status" className="text-center p-4">
                    <Loader2 aria-hidden="true" className="h-12 w-12 animate-spin text-primary mx-auto mb-4" />
                    <p className="text-muted-foreground">Carregando proposta...</p>
                </div>
            </div>
        );
    }
    const { result } = loaded;
    if (result.status === 'failed') return <LinkUnavailable title={result.title} message={result.message} />;
    return <PublicProposalView proposal={result.proposal} token={token} />;
}
