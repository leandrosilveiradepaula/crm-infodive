// Deprecated compatibility hook. The persisted deal trigger is authoritative;
// browser payloads must never dispatch a second event or claim a success.
export const checkAutomations = async (_data: unknown): Promise<false> => false;
