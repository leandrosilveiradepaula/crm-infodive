/* Test-only actions. No production URLs, credentials, account data or mutations. */
export async function getSuggestions(dealId?: string) {
    if (dealId !== 'synthetic-active') return {suggestions:[],canManage:true,created:0,source:'commercial_rules_v1' as const};
    return {canManage:true,created:0,source:'commercial_rules_v1' as const,suggestions:[{
        id: 'synthetic-suggestion-1',
        dealId: 'synthetic-deal',
        dealTitle: 'Oportunidade fictícia',
        companyName: 'Empresa fictícia',
        title: 'Reativar oportunidade fictícia',
        description: 'Exemplo de teste não produtivo',
        priority: 'high',
        suggestedDueDate: '2026-01-01',
        reasoning: 'Validar legibilidade do texto ao lado do gráfico.',
        expiresAt: '2030-01-01T00:00:00Z',
    }]};
}
export async function refreshSuggestions(dealId?: string) {
    return getSuggestions(dealId);
}
export async function acceptSuggestion(_id: string):Promise<never> { throw new Error('Mutations are disabled in the synthetic QA harness'); }
export async function dismissSuggestion(_id: string):Promise<never> { throw new Error('Mutations are disabled in the synthetic QA harness'); }
