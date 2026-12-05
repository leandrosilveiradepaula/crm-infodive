import type { Account, AccountBranch, AccountContact } from '@/types/account';

export interface ParsedCompanyData {
    name?: string;
    cnpj?: string;
    ie?: string;
    zip?: string;
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    email?: string;
    phone?: string;
}

export const CUSTOMER_SEGMENTS = [
    { value: 'Geral', label: 'Geral' },
    { value: 'Tecnologia', label: 'Tecnologia' },
    { value: 'Varejo', label: 'Varejo' },
    { value: 'Financeiro', label: 'Financeiro' },
    { value: 'Industria', label: 'Indústria' },
] as const;

export const CUSTOMER_RELATIONSHIP_TYPES = [
    { value: 'Cliente', label: 'Cliente' },
    { value: 'Parceiro', label: 'Parceiro' },
    { value: 'Fornecedor', label: 'Fornecedor' },
    { value: 'Distribuidor', label: 'Distribuidor' },
    { value: 'Fabricante', label: 'Fabricante' },
] as const;

export const CUSTOMER_STATUSES: ReadonlyArray<{ value: Account['status']; label: string }> = [
    { value: 'Ativo', label: 'Ativo' },
    { value: 'Inativo', label: 'Inativo' },
];

export function createEmptyCustomerFormData(): Partial<Account> {
    return {
        name: '',
        cnpj: '',
        ie: '',
        segment: 'Geral',
        status: 'Ativo',
        zip: '',
        street: '',
        number: '',
        complement: '',
        neighborhood: '',
        city: '',
        state: '',
        contacts: [],
        branches: [],
        tags: [],
        relationship_type: 'Cliente',
        payment_terms: '',
    };
}

export function createEmptyContact(isPrimary: boolean): AccountContact {
    return {
        id: Math.random().toString(36).slice(2, 11),
        name: '',
        email: '',
        mobile_phone: '',
        landline_phone: '',
        role: 'Colaborador',
        is_primary: isPrimary,
    };
}

export function createEmptyBranch(): AccountBranch {
    return {
        id: Math.random().toString(36).slice(2, 11),
        name: '',
        zip: '',
        street: '',
        number: '',
        complement: '',
        neighborhood: '',
        city: '',
        state: '',
        cnpj: '',
        ie: '',
    };
}

export function applyParsedCompanyData(
    prev: Partial<Account>,
    data: ParsedCompanyData,
    targetBranchId: string | null,
): Partial<Account> {
    if (targetBranchId) {
        return {
            ...prev,
            branches: prev.branches?.map((b) =>
                b.id === targetBranchId
                    ? {
                          ...b,
                          name: data.name || b.name,
                          cnpj: data.cnpj || b.cnpj,
                          ie: data.ie || b.ie,
                          zip: data.zip || b.zip,
                          street: data.street || b.street,
                          number: data.number || b.number,
                          complement: data.complement || b.complement,
                          neighborhood: data.neighborhood || b.neighborhood,
                          city: data.city || b.city,
                          state: data.state || b.state,
                      }
                    : b,
            ),
        };
    }

    return {
        ...prev,
        name: data.name || prev.name,
        cnpj: data.cnpj || prev.cnpj,
        ie: data.ie || prev.ie,
        zip: data.zip || prev.zip,
        street: data.street || prev.street,
        number: data.number || prev.number,
        complement: data.complement || prev.complement,
        neighborhood: data.neighborhood || prev.neighborhood,
        city: data.city || prev.city,
        state: data.state || prev.state,
        contacts:
            prev.contacts?.length === 0 && (data.email || data.phone)
                ? [
                      {
                          id: Math.random().toString(36).slice(2, 11),
                          name: 'Contato Principal',
                          email: data.email || '',
                          mobile_phone: data.phone || '',
                          landline_phone: '',
                          role: 'Administrativo',
                          is_primary: true,
                      },
                  ]
                : prev.contacts,
    };
}
