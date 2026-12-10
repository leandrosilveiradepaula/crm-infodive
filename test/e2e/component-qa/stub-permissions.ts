/* Offline browser fixture: there is no session, so every permission is shown. */
export const usePermissions = () => ({ can: () => true });
