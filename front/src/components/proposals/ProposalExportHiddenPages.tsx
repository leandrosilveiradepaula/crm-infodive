'use client';

import React from 'react';
import { ProposalCoverPage } from './ProposalCoverPage';
import { ProposalOverviewPage } from './ProposalOverviewPage';
import { ProposalHardwarePage } from './ProposalHardwarePage';
import { ProposalSoftwarePage } from './ProposalSoftwarePage';
import { ProposalInvestmentPage } from './ProposalInvestmentPage';
import { ProposalDifferentialsPage } from './ProposalDifferentialsPage';
import { ProposalConfidentialityPage } from './ProposalConfidentialityPage';
import type { Deal } from '@/types/deal';
import type { Account } from '@/types/account';
import type { ProposalInvestmentConfig } from './proposalInvestmentHelpers';

export interface ProposalExportRefs {
    coverRef: React.RefObject<HTMLDivElement | null>;
    overviewRef: React.RefObject<HTMLDivElement | null>;
    hardwareRef: React.RefObject<HTMLDivElement | null>;
    softwareRef: React.RefObject<HTMLDivElement | null>;
    investmentRef: React.RefObject<HTMLDivElement | null>;
    differentialsRef: React.RefObject<HTMLDivElement | null>;
    confidentialityRef: React.RefObject<HTMLDivElement | null>;
    customNotesRef: React.RefObject<HTMLDivElement | null>;
}

interface ProposalExportHiddenPagesProps extends ProposalExportRefs {
    pseudoDeal: Deal;
    createdAt: string;
    aiSummary?: string;
    clientLogo?: string;
    config: ProposalInvestmentConfig;
    distributors: Account[];
    themePrimary?: string;
    themeAccent?: string;
    generatingPpt: boolean;
}

export const ProposalExportHiddenPages: React.FC<ProposalExportHiddenPagesProps> = ({
    coverRef,
    overviewRef,
    hardwareRef,
    softwareRef,
    investmentRef,
    differentialsRef,
    confidentialityRef,
    customNotesRef,
    pseudoDeal,
    createdAt,
    aiSummary,
    clientLogo,
    config,
    distributors,
    themePrimary,
    themeAccent,
    generatingPpt,
}) => {
    const layout = generatingPpt ? 'landscape' : 'portrait';

    return (
        <div style={{ position: 'absolute', top: '-9999px', left: '-9999px', width: '210mm', pointerEvents: 'none' }}>
            <div ref={coverRef}>
                <ProposalCoverPage
                    dealTitle={pseudoDeal.title}
                    companyName={pseudoDeal.company}
                    date={new Date(createdAt).toLocaleDateString('pt-BR')}
                    clientLogo={clientLogo}
                    themePrimary={themePrimary}
                    themeAccent={themeAccent}
                    layout={layout}
                    hideValues={generatingPpt}
                />
            </div>

            <div ref={confidentialityRef}>
                <ProposalConfidentialityPage
                    themePrimary={themePrimary}
                    themeAccent={themeAccent}
                    layout={layout}
                />
            </div>

            <div ref={overviewRef}>
                <ProposalOverviewPage
                    dealTitle={pseudoDeal.title}
                    aiSummary={aiSummary}
                    themePrimary={themePrimary}
                    themeAccent={themeAccent}
                    layout={layout}
                />
            </div>

            <div ref={hardwareRef}>
                <ProposalHardwarePage
                    deal={pseudoDeal}
                    themePrimary={themePrimary}
                    themeAccent={themeAccent}
                    layout={layout}
                />
            </div>

            <div ref={softwareRef}>
                <ProposalSoftwarePage
                    deal={pseudoDeal}
                    themePrimary={themePrimary}
                    themeAccent={themeAccent}
                    layout={layout}
                />
            </div>

            <div ref={investmentRef}>
                <ProposalInvestmentPage
                    deal={pseudoDeal}
                    distributors={distributors}
                    config={config}
                    themePrimary={themePrimary}
                    themeAccent={themeAccent}
                    layout={layout}
                />
            </div>

            <div ref={differentialsRef}>
                <ProposalDifferentialsPage
                    themePrimary={themePrimary}
                    themeAccent={themeAccent}
                    layout={layout}
                />
            </div>

            <div ref={customNotesRef}>
                <div className="bg-white p-20 min-h-[1123px] w-[794px]" />
            </div>
        </div>
    );
};
