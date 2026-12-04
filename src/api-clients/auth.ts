export type LoginResult =
    | { ok: true; redirectTo: string; error?: undefined }
    | { ok?: false; error: string; redirectTo?: undefined };

export type SignupResult =
    | { ok: true; success: string; error?: undefined }
    | { ok?: false; error: string; success?: undefined };

export async function login(formData: FormData): Promise<LoginResult> {
    const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
    });

    const payload = (await response.json().catch(() => ({}))) as LoginResult;
    if (!response.ok && !payload.error) {
        return { ok: false, error: `Falha na autenticação (${response.status})` };
    }
    return payload;
}

export async function signup(formData: FormData): Promise<SignupResult> {
    const response = await fetch('/api/auth/signup', {
        method: 'POST',
        credentials: 'same-origin',
        body: formData,
    });

    const payload = (await response.json().catch(() => ({}))) as SignupResult;
    if (!response.ok && !payload.error) {
        return { ok: false, error: `Não foi possível concluir a autenticação (${response.status})` };
    }
    return payload;
}

export async function logout(): Promise<void> {
    await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
    });
}

export async function getSessionData(): Promise<{ isLoggedIn: boolean; userId?: string }> {
    const response = await fetch('/api/auth/me', {
        method: 'GET',
        credentials: 'same-origin',
    });

    if (!response.ok) {
        return { isLoggedIn: false };
    }

    const payload = (await response.json().catch(() => ({}))) as {
        isLoggedIn?: boolean;
        userId?: string;
    };
    return {
        isLoggedIn: !!payload.isLoggedIn,
        userId: payload.userId,
    };
}
