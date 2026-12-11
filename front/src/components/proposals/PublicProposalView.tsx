'use client';

import React, { useState, type ReactNode } from 'react';
import { CheckCircle2, Mail, PenLine, Printer } from 'lucide-react';
import type { PublicProposal } from '@crm/back/contracts/public-proposal';
import { toProposalProduct } from '@crm/back/contracts/proposal-view';
import { formatProposalDisplayCurrency } from '@crm/back/contracts/proposalDisplayValues';
import { Button } from '@/components/ui/button';
import type { Deal } from '@/types/deal';
import { ProposalBrandProvider } from './ProposalBrandContext';
import { ProposalConfidentialityPage } from './ProposalConfidentialityPage';
import { ProposalCoverPage } from './ProposalCoverPage';
import { ProposalCustomNotesPage } from './ProposalCustomNotesPage';
import { ProposalDifferentialsPage } from './ProposalDifferentialsPage';
import { ProposalHardwarePage } from './ProposalHardwarePage';
import { ProposalInvestmentPage } from './ProposalInvestmentPage';
import { ProposalOverviewPage } from './ProposalOverviewPage';
import { ProposalSoftwarePage } from './ProposalSoftwarePage';
import { SignatureModal } from './signature/SignatureModal';

const date = (value: string) => new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
/** A calendar date has no time zone: format the parts as they are. */
const calendarDate = (value: string) => value.split('-').reverse().join('/');

function Fact({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="text-metadata-ui text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
        </div>
    );
}

export function PublicProposalView({ proposal, token }: { proposal: PublicProposal; token: string }) {
    const { content, owner } = proposal;
    const [signing, setSigning] = useState(false);
    const deal: Deal = {
        id: '', organization_id: '', title: proposal.deal_title, company: proposal.customer_name,
        value: proposal.total_cents / 100, probability: 0, stage: 'proposal', owner: owner.name, tags: [], days_in_stage: 0,
        created_at: proposal.created_at,
        deal_products: proposal.items.map(item => toProposalProduct(item, proposal.distributors)),
    };
    const names = content.simplifiedProductNames;
    const pages: Record<PublicProposal['content']['activeSections'][number], ReactNode> = {
        cover: <ProposalCoverPage dealTitle={deal.title} companyName={deal.company} mainTitle={content.editableTexts.proposalTitle}
            date={date(proposal.created_at)} clientLogo={content.config.clientLogo} sellerName={owner.name} />,
        confidentiality: <ProposalConfidentialityPage />,
        overview: <ProposalOverviewPage dealTitle={deal.title} aiSummary={content.aiSummary} objectives={content.objectives} />,
        hardware: <ProposalHardwarePage deal={deal} simplifiedProductNames={names} />,
        software: <ProposalSoftwarePage deal={deal} simplifiedProductNames={names} />,
        custom_notes: <ProposalCustomNotesPage title={content.editableTexts.customNotesTitle} content={content.editableTexts.customNotesContent} />,
        investment: <ProposalInvestmentPage deal={deal} distributors={proposal.distributors} billingOverrides={content.config.billingOverrides}
            config={{ showBillingInfo: content.config.showBillingInfo, isPriceStudy: content.config.isPriceStudy }} simplifiedProductNames={names} />,
        differentials: <ProposalDifferentialsPage />,
    };

    return (
        <main data-slot="public-proposal" className="min-h-screen bg-background py-6 sm:py-12 px-3 sm:px-4">
            <div className="max-w-4xl mx-auto space-y-6">
                <header className="bg-card rounded-[var(--radius-panel)] shadow-card-ui p-4 sm:p-8 space-y-6">
                    <div>
                        <p className="text-metadata-ui text-muted-foreground">{proposal.brand.name}</p>
                        <h1 className="text-metric-ui font-bold text-foreground break-words">{proposal.title}</h1>
                        <p className="text-muted-foreground">Proposta #{proposal.number} · {proposal.customer_name}</p>
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-border pt-6">
                        <Fact label="Data da proposta" value={date(proposal.created_at)} />
                        <Fact label="Versão" value={`v${proposal.version}`} />
                        <Fact label="Previsão de entrega" value={proposal.delivery_forecast ? calendarDate(proposal.delivery_forecast) : 'A definir'} />
                        <Fact label="Link válido até" value={date(proposal.expires_at)} />
                    </dl>
                    <div className="flex flex-wrap gap-2 justify-between items-center text-section-title font-bold border-t border-border pt-4">
                        <span>Total</span>
                        <span className="text-primary">{formatProposalDisplayCurrency(proposal.total_cents / 100, proposal.currency)}</span>
                    </div>
                    {proposal.allow_signature && (
                        <Button className="w-full sm:w-auto" onClick={() => setSigning(true)}>
                            <PenLine aria-hidden="true" className="h-4 w-4 mr-2" />
                            Assinar proposta
                        </Button>
                    )}
                    {proposal.status === 'signed' && (
                        <p role="status" className="bg-success-subtle border border-success rounded-[var(--radius-control)] p-4 flex items-center gap-3 font-semibold text-success-readable">
                            <CheckCircle2 aria-hidden="true" className="h-6 w-6 shrink-0" />
                            Proposta assinada{proposal.signed_at ? ` em ${date(proposal.signed_at)}` : ''}
                        </p>
                    )}
                </header>

                <section aria-labelledby="proposal-owner" className="bg-card rounded-[var(--radius-panel)] shadow-card-ui p-4 sm:p-8">
                    <h2 id="proposal-owner" className="text-metadata-ui text-muted-foreground">Responsável</h2>
                    <p className="text-section-title font-semibold">{owner.name}</p>
                    <a href={`mailto:${owner.email}`} className="inline-flex items-center gap-2 text-primary break-all focus-ring">
                        <Mail aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {owner.email}
                    </a>
                </section>

                <section aria-labelledby="proposal-content" className="bg-card rounded-[var(--radius-panel)] shadow-card-ui p-4 sm:p-8 min-w-0">
                    <div className="flex flex-wrap gap-3 justify-between items-center mb-6">
                        <h2 id="proposal-content" className="text-page-title font-bold">Conteúdo da Proposta</h2>
                        <Button variant="outline" size="sm" onClick={() => window.print()}>
                            <Printer aria-hidden="true" className="h-4 w-4 mr-2" />
                            Imprimir / Salvar PDF
                        </Button>
                    </div>
                    <div role="region" aria-label="Documento público" tabIndex={0} className="overflow-x-auto bg-surface-subtle p-3 sm:p-6 rounded-[var(--radius-panel)] border border-border focus-ring">
                        <ProposalBrandProvider brand={proposal.brand} logoUrl={proposal.logo_url}>
                            <div className="space-y-8" style={{ width: '210mm', zoom: 'var(--ds-public-document-preview-scale)' }}>
                                {content.activeSections.map(section => (
                                    <div key={section} className="shadow-card-ui" data-document-section={section}>{pages[section]}</div>
                                ))}
                            </div>
                        </ProposalBrandProvider>
                    </div>
                </section>

                <p className="text-center text-body-ui text-muted-foreground">O link desta proposta é confidencial.</p>
                {signing && <SignatureModal isOpen onClose={() => setSigning(false)} proposalToken={token}
                    proposalTitle={proposal.title} companyName={proposal.customer_name} />}
            </div>
        </main>
    );
}
