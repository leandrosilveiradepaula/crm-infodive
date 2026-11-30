export interface ContractAcceptance {
    actorName: string;
    actorRole: string;
    acceptedAt: string;
    documentHash: string;
    matchesDocument: boolean;
}

export interface Contract {
    id: string;
    title: string;
    company: string;
    value: number;
    status: 'draft' | 'sent' | 'viewed' | 'signed' | 'declined';
    createdAt: string;
    updatedAt: string;
    type: 'service' | 'nda' | 'sales';
    signerName?: string;
    signerRole?: string;
    dealId?: string | null;
    proposalId?: string | null;
    content_json?: { text?: string | null };
    documentAvailable?: boolean;
    versionToken?: string;
    acceptance?: ContractAcceptance | null;
}
