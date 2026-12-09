import { Profile } from './profile';

export type { Profile };

export type Role = 'admin' | 'vendedor' | 'operacoes';

export type Permission =
    | `${'leads' | 'deals' | 'activities' | 'items' | 'proposals' | 'clients' | 'contacts' | 'orders' | 'invoices' | 'installments' | 'delivery' | 'goals' | 'campaigns' | 'planning' | 'commission_rules' | 'products' | 'costs'}:${'read' | 'create' | 'edit' | 'delete'}`
    | 'deals:close'
    | 'clients:edit_billing'
    | 'commissions:read'
    | 'commissions:pay'
    | 'dashboard:read'
    | 'reports:export'
    | 'mail:read'
    | 'automations:manage'
    | 'files:delete'
    | 'leads:view_all'
    | 'deals:view_all'
    | 'deals:change_owner'
    | 'clients:view_all'
    | 'settings:manage_users'
    | 'settings:configure_pipeline'
    | 'settings:manage_organization'
    | 'audit:view'
    | 'goals:manage'
    | 'documents:write';

export interface AuthContextType {
    user: { id: string; email?: string } | null;
    profile: Profile | null;
    permissions: readonly Permission[];
    loading: boolean;
    isAdmin: boolean;
    signOut: () => Promise<void>;
}
