import type { PublicProposal } from '../contracts/public-proposal';
import type { ProposalContent, ProposalDistributor, ProposalItem } from '../contracts/proposal-document';

/** The released version as the database function returns it. */
export type ReleasedProposal = Omit<PublicProposal, 'content' | 'items' | 'distributors' | 'brand' | 'logo_url'> & {
    content: ProposalContent;
    items: ProposalItem[];
    distributors: ProposalDistributor[];
    brand: PublicProposal['brand'];
};

/** Allow list of the public answer: a field added to the snapshot stays private until it is named here. */
export function toPublicProposal(released: ReleasedProposal, logoUrl: string | null): PublicProposal {
    const { content, brand } = released;
    const showBilling = content.config.showBillingInfo;
    const billed = new Set(showBilling ? released.items.flatMap(item => item.distributor_id ?? []) : []);
    return {
        number: released.number, version: released.version, status: released.status,
        allow_signature: released.allow_signature && released.status !== 'signed',
        signed_at: released.signed_at, title: released.title, deal_title: released.deal_title,
        customer_name: released.customer_name, created_at: released.created_at, expires_at: released.expires_at,
        delivery_forecast: released.delivery_forecast,
        owner: { name: released.owner.name, email: released.owner.email },
        content: {
            activeSections: content.activeSections,
            editableTexts: content.editableTexts,
            config: {
                showBillingInfo: showBilling,
                isPriceStudy: content.config.isPriceStudy,
                clientLogo: content.config.clientLogo,
                billingOverrides: Object.fromEntries(Object.entries(content.config.billingOverrides).filter(([id]) => billed.has(id))),
            },
            aiSummary: content.aiSummary,
            objectives: content.objectives,
            simplifiedProductNames: content.simplifiedProductNames,
            softwareHighlights: content.softwareHighlights,
            benefitTiles: content.benefitTiles,
        },
        items: released.items.map(item => ({
            id: item.id, parent_id: item.parent_id, distributor_id: item.distributor_id, name: item.name,
            sku: item.show_sku_on_proposal ? item.sku : null,
            category: item.category, subcategory: item.subcategory, manufacturer: item.manufacturer,
            description: item.description, quantity: item.quantity, pricing_model: item.pricing_model,
            is_optional: item.is_optional, is_usd: item.is_usd, present_in_usd: item.present_in_usd,
            // The rate is only needed to show a price in dollars.
            exchange_rate: item.present_in_usd ? item.exchange_rate : null,
            unit_price_cents: item.unit_price_cents,
        })),
        distributors: released.distributors.filter(distributor => billed.has(distributor.id))
            .map(({ id, name, cnpj, payment_terms }) => ({ id, name, cnpj, payment_terms })),
        brand: { name: brand.name, cnpj: brand.cnpj, primary_color: brand.primary_color, secondary_color: brand.secondary_color },
        logo_url: logoUrl,
        total_cents: released.total_cents, currency: released.currency,
    };
}
