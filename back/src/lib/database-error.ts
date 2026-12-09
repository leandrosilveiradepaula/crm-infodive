/** Driver details must remain private even when wrapped in a typed API error. */
export function hasDatabaseDetails(error: unknown, seen = new Set<object>()): boolean {
    if (!error || typeof error !== 'object' || seen.has(error)) return false;
    seen.add(error);
    if ('details' in error || 'hint' in error) return true;
    if ('code' in error && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code)) return true;
    return 'cause' in error && hasDatabaseDetails(error.cause, seen);
}

export function hasDatabaseErrorCode(error: unknown, code: string, seen = new Set<object>()): boolean {
    if (!error || typeof error !== 'object' || seen.has(error)) return false;
    seen.add(error);
    if ('code' in error && error.code === code) return true;
    return 'cause' in error && hasDatabaseErrorCode(error.cause, code, seen);
}
