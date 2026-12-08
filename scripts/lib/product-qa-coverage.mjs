// Explicit release contract: require the identity and PASS of every journey,
// not just a stale numeric count or a successful subset.
const baseJourneys=[
    'synthetic-fixture-boundaries',
    'authenticate-administrator',
    'operational-readiness-and-authorization',
    'audit-history-authorized-filtered-stable-pagination',
    'configure-pipeline-order-and-apply-to-board',
    'catalog-form-receipts-and-role-boundaries',
    'supplier-price-list-preview-confirm-history',
    'supplier-list-catalog-only-and-mixed-costs',
    'create-company-through-form',
    'create-contact-linked-to-company',
    'reject-stale-company-edit-and-preserve-newer-save',
    'create-lead-through-form',
    'create-opportunity-linked-to-company',
    'opportunity-explicit-currency-edit',
    'opportunity-read-only-supplier-references',
    'create-activity-linked-to-opportunity',
    'save-and-reopen-proposal-draft',
    'real-orders-list-and-status-write',
    'sales-owner-read-scope-and-debug-retirement',
    'independent-tenant-and-api-boundary',
    'foreign-editor-denied',
    'anonymous-root-protection',
    'anonymous-token-denial-and-view-receipt',
    'public-signature-concurrency-and-projection',
    'contract-draft-document-pdf-and-internal-acceptance',
    'automation-configure-activate-real-event-task-history',
    'automation-daily-schedule-real-task-and-receipt',
    'service-desk-actual-ticket-context-and-history',
    'mailbox-disconnect-preserves-crm-session-and-blocks-unbound-cursors',
    'reporting-snapshot-real-scope-and-commercial-values',
    'commercial-recommendation-local-real-acceptance',
];
export const requiredProductJourneys=Object.freeze([
    ...baseJourneys,
    ...['desktop','tablet','mobile'].flatMap(device=>['light','dark'].flatMap(theme=>
        ['editor','public-proposal','customer-portal'].map(family=>family+'-'+device+'-'+theme))),
    'portal-empty-product-and-owner-state',
    'public-proposal-loading-and-invalid-ui',
]);
export function evaluateProductCoverage(checks){
    if(!Array.isArray(checks))throw Error('PRODUCT_QA_INVALID_COVERAGE');
    const required=new Set(requiredProductJourneys);
    const seen=new Map();
    const unexpected=new Set(),nonPassed=new Set();
    for(const check of checks){
        const name=typeof check?.name==='string'&&/^[a-z0-9-]{1,120}$/.test(check.name)?check.name:'invalid-journey-name';
        seen.set(name,(seen.get(name)||0)+1);
        if(!required.has(name))unexpected.add(name);
        if(check?.status!=='passed')nonPassed.add(name);
    }
    const missing=requiredProductJourneys.filter(name=>!seen.has(name));
    const duplicate=[...seen].filter(([,count])=>count>1).map(([name])=>name);
    const result={expected:required.size,actual:checks.length,missing,duplicate,unexpected:[...unexpected],nonPassed:[...nonPassed]};
    return {...result,pass:checks.length===required.size&&[missing,duplicate,result.unexpected,result.nonPassed].every(items=>items.length===0)};
}
