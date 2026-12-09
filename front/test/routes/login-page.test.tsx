import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MICROSOFT_AUTH_ERRORS } from '@crm/back/contracts/auth';

const mocks = vi.hoisted(() => ({
    push: vi.fn(),
    searchParams: new URLSearchParams(),
    getSessionData: vi.fn<() => Promise<{ isLoggedIn: boolean }>>(),
    signInWithMicrosoft: vi.fn<
        (callbackURL?: string) => Promise<
            | { ok: true; url: string }
            | { ok: false; error: string; code?: string }
        >
    >(),
}));

vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: mocks.push }),
    useSearchParams: () => mocks.searchParams,
}));

vi.mock('@/api-clients/auth', () => ({
    getSessionData: mocks.getSessionData,
    signInWithMicrosoft: mocks.signInWithMicrosoft,
}));

import LoginPage from '@/app/login/page';

describe('LoginPage (Microsoft-only auth, Story 4.1)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.searchParams = new URLSearchParams();
        mocks.getSessionData.mockResolvedValue({ isLoggedIn: false });
    });

    it('renders Microsoft login button and exposes no email/password or invite signup inputs', async () => {
        render(<LoginPage />);

        const button = await screen.findByRole('button', { name: /Entrar com Microsoft/i });
        expect(button).toBeInTheDocument();
        expect(screen.queryByPlaceholderText(/seu@email/i)).toBeNull();
        expect(screen.queryByLabelText(/senha/i)).toBeNull();
        expect(document.querySelector('input[type="password"]')).toBeNull();
        expect(document.querySelector('input[type="email"]')).toBeNull();
    });

    it('shows "Procure um Admin" message when redirected with profile_inactive', async () => {
        mocks.searchParams = new URLSearchParams('error=profile_inactive');
        render(<LoginPage />);

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(/Procure um Admin/i);
    });

    it('shows tenant refusal message when redirected with tenant_mismatch', async () => {
        mocks.searchParams = new URLSearchParams('error=tenant_mismatch');
        render(<LoginPage />);

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(MICROSOFT_AUTH_ERRORS.tenant_mismatch);
    });

    it('calls signInWithMicrosoft and displays rate-limit error when refused with 429', async () => {
        mocks.signInWithMicrosoft.mockResolvedValue({
            ok: false,
            code: 'CRM_RATE_LIMITED',
            error: MICROSOFT_AUTH_ERRORS.rate_limited,
        });

        render(<LoginPage />);

        const button = await screen.findByRole('button', { name: /Entrar com Microsoft/i });
        fireEvent.click(button);

        await waitFor(() => {
            expect(mocks.signInWithMicrosoft).toHaveBeenCalledWith('/dashboard');
        });
        expect(await screen.findByRole('alert')).toHaveTextContent(MICROSOFT_AUTH_ERRORS.rate_limited);
    });
});
