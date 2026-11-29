// Translate only known, bounded error identifiers; never return raw database details.
const messages: Record<string, string> = {
    CRM_ACTOR_DENIED: 'Operação não autorizada para seu perfil.',
    CRM_LEAD_NOT_FOUND: 'Lead não encontrado ou acesso negado.',
    CRM_LEAD_REQUIRED_FIELDS: 'Empresa, contato e CNPJ são obrigatórios.',
    CRM_LEAD_ACCOUNT_EXISTS: 'Já existe empresa com esse CNPJ. Revise o cadastro antes de converter.',
    CRM_LEAD_NOT_CONVERTIBLE: 'Lead já convertido ou perdido.',
    CRM_LEAD_RECEIPT_REQUIRES_REVIEW: 'Conversão anterior exige revisão dos registros vinculados.',
    CRM_DEAL_DENIED: 'Oportunidade não encontrada ou acesso negado.',
    CRM_DEAL_PRODUCTS_FROZEN: 'Oportunidade com venda registrada. Os produtos precisam de um fluxo de revisão comercial.',
    CRM_PRODUCT_INVALID: 'Produto, valores ou vínculos inválidos.',
    CRM_PRODUCT_INPUT_INVALID: 'Campos de alteração dos produtos inválidos.',
    CRM_PRODUCT_PARENT_INVALID: 'O produto pai pertence a outra oportunidade ou não existe.',
    CRM_PRODUCT_PARENT_CYCLE: 'O vínculo entre produtos criaria um ciclo.',
    CRM_SALES_DENIED: 'Pedido ou parcela não encontrado ou acesso negado.',
    CRM_SALES_STATE_INVALID: 'Alteração de situação inválida.',
    CRM_DEAL_EXISTING_ORDERS_OR_LOST: 'Oportunidade perdida ou com pedidos anteriores. Revise antes de fechar.',
    CRM_DEAL_EVIDENCE_REQUIRED: 'Anexe uma evidência de fechamento válida.',
    CRM_DEAL_NO_PRODUCTS: 'Adicione produtos antes de fechar a oportunidade.',
    CRM_DEAL_PRODUCT_INVALID: 'Revise os produtos, valores e distribuidores da oportunidade.',
    CRM_DEAL_ACCOUNT_INVALID: 'Cliente da oportunidade inválido.',
    CRM_DEAL_RECEIPT_REQUIRES_REVIEW: 'Fechamento anterior exige revisão dos pedidos vinculados.',
    CRM_ORDER_TOTAL_MISMATCH: 'O total não corresponde à soma dos itens.',
    CRM_ORDER_REQUEST_CONFLICT: 'A solicitação anterior contém dados diferentes. Revise o pedido.',
    CRM_ORDER_RECEIPT_REQUIRES_REVIEW: 'Pedido anterior exige revisão.',
    CRM_INVOICE_ALREADY_LINKED: 'O pedido já possui nota fiscal. Revise o registro.',
    CRM_INVOICE_STALE_STATUS: 'Pedido alterado por outra operação. Recarregue antes de confirmar.',
    CRM_INVOICE_EXISTING_INSTALLMENTS: 'Já existem parcelas no pedido. Revise-as antes da importação.',
    CRM_INVOICE_ORDER_DENIED: 'Pedido não encontrado ou acesso negado.',
    CRM_GOALS_SCENARIO_DENIED: 'Cenário não encontrado ou acesso negado.',
    CRM_GOALS_WEIGHTS_INVALID: 'Distribuição de metas inválida. Revise os usuários e percentuais.',
    CRM_GOALS_QUARTERS_INVALID: 'Distribuição trimestral inválida.',
    CRM_GOALS_SCENARIO_INVALID: 'Revise os valores do cenário.',
};
export function commercialRpcError(error: { message?: string } | null, fallback: string): string {
    const message = error?.message;
    return message && Object.hasOwn(messages, message) ? messages[message] : fallback;
}
