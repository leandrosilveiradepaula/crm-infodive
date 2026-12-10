/** Numeric conversion stays at the persistence boundary (AD-3). */
export function centsToNumeric(cents: number): string {
    if (!Number.isSafeInteger(cents)) throw new RangeError('Invalid cents');
    const amount = BigInt(cents);
    const magnitude = amount < BigInt(0) ? -amount : amount;
    return `${amount < BigInt(0) ? '-' : ''}${magnitude / BigInt(100)}.${String(magnitude % BigInt(100)).padStart(2, '0')}`;
}

export function numericToCents(value: string): number {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
    if (!match) throw new RangeError('Invalid numeric amount');
    const magnitude = BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? '').padEnd(2, '0'));
    const cents = Number(match[1] ? -magnitude : magnitude);
    if (!Number.isSafeInteger(cents)) throw new RangeError('Amount exceeds safe integer range');
    return cents;
}
