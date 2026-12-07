import { ROLE_PERMISSIONS } from '../contracts/permission-matrix';
import type { Role } from '../contracts/auth';

/** Match the actual server role matrix, not arbitrary caller-provided role labels. */
export function assignableRole(value: unknown): Role | null {
    const role = value === 'sales' ? 'vendedor' : value;
    return typeof role === 'string' && Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, role)
        ? role as Role : null;
}

export function adminProfilePatch(value: unknown, allowStatus = false): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const input = value as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    if (input.full_name !== undefined && input.name !== undefined && input.full_name !== input.name) return null;
    const name = input.full_name !== undefined ? input.full_name : input.name;
    for (const [field, raw, max] of [
        ['full_name', name, 160], ['phone', input.phone, 60], ['email', input.email, 254],
    ] as const) {
        if (raw === undefined) continue;
        if (raw !== null && (typeof raw !== 'string' || raw.length > max)) return null;
        patch[field] = raw;
    }
    if (input.role !== undefined) {
        const role = assignableRole(input.role);
        if (!role) return null;
        patch.role = role;
    }
    if (input.roles !== undefined) {
        if (!Array.isArray(input.roles) || input.roles.length === 0 || input.roles.length > 4) return null;
        const roles = input.roles.map(assignableRole);
        if (roles.some(role => role === null) || new Set(roles).size !== roles.length) return null;
        // Preserve the existing first-selected-role authority. Never invent a fallback role.
        patch.roles = roles;
        patch.role = roles[0];
    }
    if (allowStatus && input.status !== undefined) {
        if (input.status !== 'active' && input.status !== 'inactive') return null;
        patch.status = input.status;
    }
    return Object.keys(patch).length ? patch : null;
}

/** UI labels are not permission grants. Preserve unknown legacy labels for review. */
export function displayRole(value: string): string {
    return value === 'vendedor' ? 'sales' : value;
}
