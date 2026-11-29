// Legacy hook retained for compatibility with callers. No rule engine runs here.
// Never report a successful execution when no rule has been evaluated or applied.
export const checkAutomations = async (_data: unknown): Promise<false> => false;
