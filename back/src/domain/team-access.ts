import { roleAllowsPermission } from './permission-matrix';

export function canReceivePortfolio(role: unknown): boolean {
    return roleAllowsPermission(role, 'leads:edit') && roleAllowsPermission(role, 'deals:edit');
}
