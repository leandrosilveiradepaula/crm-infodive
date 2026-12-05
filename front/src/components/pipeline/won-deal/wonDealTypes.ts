export type EvidenceCategory = 'email_confirmacao' | 'ordem_compra' | 'proposta_assinada';

export interface WonDealProductRow {
    sku: string;
    quantity: number;
    unitPrice: number;
}

export interface WonDealFormData {
    dealerName: string;
    dealerCnpj: string;
    userName: string;
    userCnpj: string;
    userIe: string;
    userAddress: string;
    userNeighborhood: string;
    userZip: string;
    userCity: string;
    userState: string;
    userContact: string;
    userPhone: string;
    userEmail: string;
    bidNumber: string;
    billingType: 'reseller' | 'end_user';
    paymentTerms: string;
    products: WonDealProductRow[];
}

export const INITIAL_WON_DEAL_FORM_DATA: WonDealFormData = {
    dealerName: '',
    dealerCnpj: '',
    userName: '',
    userCnpj: '',
    userIe: '',
    userAddress: '',
    userNeighborhood: '',
    userZip: '',
    userCity: '',
    userState: '',
    userContact: '',
    userPhone: '',
    userEmail: '',
    bidNumber: '',
    billingType: 'end_user',
    paymentTerms: '30 DDF',
    products: [],
};
