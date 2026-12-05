export function getSessionSecret(): string {
    const secret = process.env.SESSION_SECRET;
    if (!secret || secret.length < 32) {
        throw new Error('SESSION_SECRET is not configured or shorter than 32 characters.');
    }
    return secret;
}
