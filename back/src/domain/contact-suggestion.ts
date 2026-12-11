import { z } from 'zod';

export interface MailSender { email: string; name: string }

const address = z.email().max(320);
/** The longest name a Contact accepts. */
const NAME_LIMIT = 200;

/** One entry per address, only with addresses a Contact accepts, never the mailbox itself. */
export function suggestionSenders(senders: readonly MailSender[], ownAddresses: readonly (string | null)[]): MailSender[] {
    const own = new Set(ownAddresses.map((value) => value?.trim().toLowerCase()));
    const unique = new Map<string, MailSender>();
    for (const sender of senders) {
        const email = sender.email.trim().toLowerCase();
        if (own.has(email) || unique.has(email) || !address.safeParse(email).success) continue;
        unique.set(email, { email, name: sender.name.trim().slice(0, NAME_LIMIT).trim() || email.slice(0, NAME_LIMIT) });
    }
    return [...unique.values()];
}
