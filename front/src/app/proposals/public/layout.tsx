import type { Metadata } from 'next';
import type { ReactNode } from 'react';

/** The token is in the URL: it must not leak as a referrer nor be indexed. */
export const metadata: Metadata = { referrer: 'no-referrer', robots: { index: false, follow: false } };

export default function PublicProposalLayout({ children }: { children: ReactNode }) {
    return children;
}
