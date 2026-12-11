import type { ProposalContent, ProposalDetail } from '../../src/contracts/proposal-document';

export function proposalContent(title = 'Synthetic proposal'): ProposalContent {
    return {
        activeSections: ['cover', 'investment'],
        editableTexts: {
            proposalTitle: title, confidentialityText: 'Synthetic confidentiality', differentials: [],
            priceStudyValidity: '30/01/2027', generalNotes: '', customNotesTitle: 'Notes', customNotesContent: '',
        },
        config: { template: 'executivo', showBillingInfo: true, isPriceStudy: false, allowSignature: true, includeAISummary: false, billingOverrides: {} },
    };
}

export function proposalDetail(): ProposalDetail {
    const created = '2026-06-15T12:00:00.000Z';
    const content = proposalContent();
    return {
        id: '22222222-2222-4222-8222-222222222222', deal_id: '33333333-3333-4333-8333-333333333333', number: 'PROP-2026-0001',
        status: 'draft', allow_signature: false, signed_source: null, signer: null, current_version: 1, revision: 1,
        title: content.editableTexts.proposalTitle, customer_name: 'Synthetic company', total_cents: 250_000, currency: 'BRL',
        sent_at: null, signed_at: null, created_at: created, updated_at: created,
        versions: [{ version: 1, title: content.editableTexts.proposalTitle, total_cents: 250_000, currency: 'BRL', created_at: created }],
        document: {
            number: 'PROP-2026-0001', version: 1, title: content.editableTexts.proposalTitle, deal_title: 'Synthetic project',
            customer_name: 'Synthetic company', content, distributors: [], total_cents: 250_000, currency: 'BRL', created_at: created,
            items: [{
                id: '44444444-4444-4444-8444-444444444444', parent_id: null, distributor_id: null, product_id: null,
                name: 'Synthetic server', sku: null, category: 'Hardware', subcategory: null, manufacturer: null, description: '',
                show_sku_on_proposal: true, quantity: 2, pricing_model: 'one_time', is_optional: false, is_bid: false,
                is_usd: false, present_in_usd: false, exchange_rate: null, unit_price_cents: 125_000,
            }],
            brand: {
                name: 'Synthetic brand', support_email: '', cnpj: '00.000.000/0001-00', ie: '', street: '', number: '', complement: '',
                neighborhood: '', city: '', state: '', zip: '', primary_color: null, secondary_color: null, logo_file_id: null,
            },
        },
    };
}

/** Every FR-16 section filled with a distinct marker, billed by the Organization and by a Distributor. */
export function fullProposalDetail(): ProposalDetail {
    const detail = proposalDetail();
    const base = detail.document.items[0]!;
    const distributorId = '55555555-5555-4555-8555-555555555555';
    detail.document = {
        ...detail.document,
        deal_title: 'QAPROJETO', customer_name: 'QACLIENTE',
        brand: { ...detail.document.brand, name: 'QAMARCA' },
        distributors: [{ id: distributorId, name: 'QADISTRIBUIDOR', cnpj: '11.111.111/0001-11', payment_terms: 'QAPRAZO30; QAPRAZO60', account_branches: [] }],
        items: [
            {
                ...base, name: 'QASERVIDOR', sku: 'QASKU-1',
                description: JSON.stringify([{ id: '1', description: 'QAESPECIFICACAO', quantity: 1, unit_price: 0, is_visible_on_proposal: true }]),
            },
            {
                ...base, id: '66666666-6666-4666-8666-666666666666', name: 'QALICENCA', category: 'Software',
                pricing_model: 'monthly', quantity: 1, unit_price_cents: 40_000, distributor_id: distributorId,
            },
            { ...base, id: '77777777-7777-4777-8777-777777777777', name: 'QAOPCIONAL', is_optional: true, quantity: 1, unit_price_cents: 9_900 },
        ],
        content: {
            ...detail.document.content,
            activeSections: ['cover', 'confidentiality', 'overview', 'hardware', 'software', 'investment', 'differentials', 'custom_notes'],
            editableTexts: {
                ...detail.document.content.editableTexts,
                proposalTitle: 'QATITULO', confidentialityText: 'QACONFIDENCIAL',
                differentials: [{ title: 'QADIFERENCIAL', description: 'QADIFERENCIALDESC', icon: '' }],
                customNotesTitle: 'QANOTASTITULO', customNotesContent: 'QANOTAS',
            },
            config: { ...detail.document.content.config, includeAISummary: true },
            aiSummary: 'QARESUMO',
            objectives: [{ number: '01', title: 'QAOBJETIVO', description: 'QAOBJETIVODESC' }],
            softwareHighlights: [{ title: 'QADESTAQUE', value: 'QADESTAQUEDESC' }],
            benefitTiles: [{ value: '1', label: 'QABENEFICIO' }],
        },
    };
    return detail;
}
