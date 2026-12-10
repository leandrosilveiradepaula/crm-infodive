/** AD-3: the single rounding rule for money. Integer division, half up, non-negative operands. */
export function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
    const two = BigInt(2);
    return (numerator * two + denominator) / (denominator * two);
}
