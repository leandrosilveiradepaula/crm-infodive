// Only the fields used by the customer document are delivered to a public
// bearer-link viewer. Internal CRM identifiers, costs and margins are omitted.
const productFields = ['id','name','sku','description','tech_details','quantity','unit_price','unitPrice','total','category','subcategory',
    'pricing_model','display_name','custom_label','manufacturer','show_sku_on_proposal','is_visible_on_proposal','display_order',
    'parent_id','is_optional','billing_type','distributor_id','distributor_cnpj','duration','duration_unit','is_usd','present_in_usd','exchange_rate','ncm','icms','ipi'];
const contentFields = ['activeSections','sections','editableTexts','aiSummary','objectives','simplifiedProductNames','softwareHighlights','benefitTiles'];
const configFields = ['template','clientLogo','includeCover','includeConfidentiality','includeOverview','includeHardware',
    'includeSoftware','includeInvestment','includeDifferentials','includeAISummary','includeProductDetails','includeTechnicalSpecs',
    'includeROIAnalysis','showBillingInfo','isPriceStudy','customTitle'];
function pick(input: unknown, keys: string[]): Record<string, unknown> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
    const row = input as Record<string,unknown>;
    return Object.fromEntries(keys.filter(k => Object.hasOwn(row,k)).map(k => [k,row[k]]));
}
export function publicProposalContent(raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const row=raw as Record<string,unknown>;
    return {...pick(row,contentFields), config:pick(row.config,configFields)};
}
export function publicProposalProducts(raw: unknown) {
    return Array.isArray(raw) ? raw.filter(x=>x && typeof x==='object' && !Array.isArray(x)).map(x=>pick(x,productFields)) : [];
}
