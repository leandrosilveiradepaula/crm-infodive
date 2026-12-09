import { getAdminDb, type AdminDb } from './supabase/context';
import { requireSessionContext, type AuthorizedSessionContext } from './auth-server';
import { canAccessPermission, isKnownRole, roleAllowsPermission, type PermissionActor, type PermissionTarget } from '../domain/permission-matrix';
import type { Permission, Role } from '../contracts/auth';
import { CrmApiError } from '../contracts/api-rpc';

export interface AuthorizedActorContext extends AuthorizedSessionContext {
  admin: AdminDb;
  role: Role;
}

/** Services call this with repository metadata before reading or mutating a record. */
export function requireActorPermission(actor: PermissionActor, permission: Permission, target: PermissionTarget): void {
  if (!canAccessPermission(actor, permission, target)) throw new CrmApiError('CRM_FORBIDDEN');
}

/**
 * Resolves the active, tenant-verified profile role from the database.
 * Returns null if the profile is missing, inactive, cross-tenant, or has an unrecognized role.
 */
export async function resolveActiveProfileRole(
  admin: AdminDb,
  userId: string,
  organizationId: string
): Promise<Role | null> {
  const { data: profile, error } = await admin
    .from('profiles')
    .select('role,status,organization_id')
    .eq('id', userId)
    .eq('organization_id', organizationId)
    .maybeSingle();

  if (
    error ||
    !profile ||
    profile.status !== 'active' ||
    profile.organization_id !== organizationId ||
    !isKnownRole(profile.role)
  ) {
    return null;
  }

  return profile.role;
}

/**
 * Verifies that an active profile in the given organization holds the required permission.
 */
export async function requireActiveRoleForPermission(
  admin: AdminDb,
  userId: string,
  organizationId: string,
  permission: Permission,
  errorMessage = 'Forbidden: server-side permission required'
): Promise<Role> {
  const role = await resolveActiveProfileRole(admin, userId, organizationId);
  if (!role || !roleAllowsPermission(role, permission)) {
    throw new CrmApiError('CRM_FORBIDDEN', errorMessage);
  }
  return role;
}

/**
 * Authenticates the signed session, obtains the admin DB client, and verifies
 * that the current active profile holds the requested permission.
 */
export async function requireAuthorizedActor(
  permission: Permission,
  errorMessage = 'Forbidden: server-side permission required'
): Promise<AuthorizedActorContext> {
  const context = await requireSessionContext();
  const admin = getAdminDb();
  const role = await requireActiveRoleForPermission(
    admin,
    context.userId,
    context.organizationId,
    permission,
    errorMessage
  );
  return { ...context, admin, role };
}

/**
 * The service_role bypasses RLS: no privileged server mutation may rely on
 * a PermissionGate, user_metadata, cached cookie role, or caller-provided org.
 * Every call verifies the signed session and a CURRENT trusted profile row.
 */
export async function requirePermission(permission: Permission): Promise<AuthorizedSessionContext> {
  const context = await requireSessionContext();
  const admin = getAdminDb();
  await requireActiveRoleForPermission(admin, context.userId, context.organizationId, permission);
  return context;
}
