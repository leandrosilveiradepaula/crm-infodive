import { useState } from 'react';
import { toast } from 'sonner';
import { Packer } from 'docx';
import { saveAs } from 'file-saver';
import {
    buildProposalDocxDocument,
    buildProposalDocxFilename,
    type DocxProposalInput,
} from '@/utils/proposalDocxBuilder';

async function loadImageBuffer(url: string): Promise<Uint8Array | null> {
    try {
        const isBrowser = typeof window !== 'undefined';
        const requestUrl = isBrowser && url.startsWith('/') ? `${window.location.origin}${url}` : url;
        const response = await fetch(requestUrl);
        if (!response.ok) throw new Error(`Status: ${response.status}`);
        const buffer = await response.arrayBuffer();
        return new Uint8Array(buffer);
    } catch {
        return null;
    }
}

export function useProposalDocx() {
    const [generatingDocx, setGeneratingDocx] = useState(false);

    const handleDownloadDocx = async (proposal: DocxProposalInput) => {
        if (!proposal.content) {
            toast.error('Conteúdo da proposta não disponível para geração de DOCX.');
            return;
        }

        setGeneratingDocx(true);
        const toastId = toast.loading('Gerando Documento Word Premium...');

        try {
            const clientLogo = proposal.content.config?.clientLogo;
            const [logoBuffer, dataCenterBuffer, clientLogoBuffer] = await Promise.all([
                loadImageBuffer('/assets/logo-infodive.png'),
                loadImageBuffer('/assets/datacenter-corridor.jpg'),
                clientLogo ? loadImageBuffer(clientLogo) : Promise.resolve(null),
            ]);

            const doc = buildProposalDocxDocument(proposal, {
                logoBuffer,
                dataCenterBuffer,
                clientLogoBuffer,
            });

            const buffer = await Packer.toBlob(doc);
            saveAs(buffer, buildProposalDocxFilename(proposal));

            toast.success('Documento Word de Alta Fidelidade gerado!', { id: toastId });
        } catch {
            toast.error('Falha ao gerar o Word Premium.', { id: toastId });
        } finally {
            setGeneratingDocx(false);
        }
    };

    return { generatingDocx, handleDownloadDocx };
}
