'use client';

import React, { createContext, useContext, useMemo } from 'react';
import type { ProposalBrand } from '@crm/back/contracts/proposal-document';

export interface ProposalBrandIdentity {
    name: string;
    cnpj: string;
    logoUrl: string;
}

const DEFAULT_LOGO = '/assets/logo-infodive.png';
const ProposalBrandContext = createContext<ProposalBrandIdentity>({ name: '', cnpj: '', logoUrl: DEFAULT_LOGO });

/** Organization identity for the preview pages; it comes from the Settings. */
export function ProposalBrandProvider({ brand, logoUrl, children }: {
    brand?: Pick<ProposalBrand, 'name' | 'cnpj'>;
    logoUrl?: string | null;
    children: React.ReactNode;
}) {
    const identity = useMemo(
        () => ({ name: brand?.name ?? '', cnpj: brand?.cnpj ?? '', logoUrl: logoUrl || DEFAULT_LOGO }),
        [brand, logoUrl],
    );
    return <ProposalBrandContext.Provider value={identity}>{children}</ProposalBrandContext.Provider>;
}

export function useProposalBrand() {
    return useContext(ProposalBrandContext);
}
