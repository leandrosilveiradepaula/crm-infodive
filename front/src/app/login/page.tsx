'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { getMicrosoftAuthErrorMessage } from '@crm/back/contracts/auth';
import { getSessionData, signInWithMicrosoft } from '@/api-clients/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertCircle, ArrowRight, Loader2, ShieldCheck } from 'lucide-react';

function LoginForm() {
    const searchParams = useSearchParams();
    const router = useRouter();

    const callbackError = getMicrosoftAuthErrorMessage(searchParams.get('error'));
    const [loading, setLoading] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [checkingSession, setCheckingSession] = useState(true);

    useEffect(() => {
        async function checkSession() {
            try {
                const session = await getSessionData();
                if (session.isLoggedIn) {
                    router.push('/dashboard');
                    return;
                }
            } catch {
                // Unauthenticated or unavailable backend keeps the login screen visible.
            }
            setCheckingSession(false);
        }
        checkSession();
    }, [router]);

    async function handleMicrosoftLogin() {
        setLoading(true);
        setActionError(null);

        let navigating = false;
        try {
            const result = await signInWithMicrosoft('/dashboard');
            if (!result.ok) {
                setActionError(result.error);
                return;
            }
            navigating = true;
            window.location.assign(result.url);
        } catch (err: unknown) {
            setActionError(
                err instanceof Error && err.message
                    ? err.message
                    : 'Não foi possível iniciar o login com a Microsoft.',
            );
        } finally {
            if (!navigating) {
                setLoading(false);
            }
        }
    }

    if (checkingSession) {
        return (
            <div className="flex flex-col items-center justify-center p-8 space-y-4">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-muted-foreground text-body-ui font-medium animate-pulse ds-case-default tracking-normal">
                    Validando acesso...
                </p>
            </div>
        );
    }

    const displayedError = actionError ?? callbackError;

    return (
        <Card className="w-full max-w-md bg-card border-border text-foreground relative z-10 shadow-card-ui animate-in fade-in zoom-in duration-300">
            <CardHeader className="text-center space-y-4 pt-8">
                <div className="h-16 w-16 bg-primary rounded-[var(--radius-panel)] flex items-center justify-center mx-auto shadow-card-ui shadow-primary/30">
                    <ShieldCheck className="h-8 w-8 text-primary-foreground" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                    <CardTitle className="text-page-title font-semibold tracking-normal">
                        Acesso ao CRM Infodive
                    </CardTitle>
                    <CardDescription className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal">
                        Entre com sua conta Microsoft corporativa da Infodive
                    </CardDescription>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                {displayedError && (
                    <div
                        role="alert"
                        className="p-3 bg-destructive/10 border border-destructive/30 rounded-[var(--radius-panel)] flex items-center gap-3 text-destructive-readable text-metadata-ui font-semibold ds-case-default"
                    >
                        <AlertCircle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                        <span>{displayedError}</span>
                    </div>
                )}

                <Button
                    type="button"
                    size="lg"
                    className="w-full"
                    disabled={loading}
                    onClick={handleMicrosoftLogin}
                >
                    {loading ? (
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    ) : (
                        <>
                            Entrar com Microsoft
                            <ArrowRight className="h-5 w-5 ml-2" aria-hidden="true" />
                        </>
                    )}
                </Button>
            </CardContent>
            <CardFooter className="justify-center border-t border-border pt-6 flex-col space-y-2 pb-8 text-center">
                <p className="text-metadata-ui text-muted-foreground font-medium tracking-normal cursor-default">
                    Acesso restrito à equipe Infodive com perfil ativo no CRM.
                </p>
                <p className="text-metadata-ui text-muted-foreground font-medium tracking-normal cursor-default">
                    Não consegue entrar? Procure um Admin.
                </p>
            </CardFooter>
        </Card>
    );
}

export default function LoginPage() {
    return (
        <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 relative overflow-hidden">
            <div className="mb-12 relative z-10 flex flex-col items-center">
                <div className="text-metric-ui font-semibold text-foreground tracking-normal flex items-center gap-2">
                    <div className="w-10 h-10 bg-primary rounded-[var(--radius-panel)]" />
                    INFODIVE<span className="text-primary">CRM</span>
                </div>
                <div className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal mt-2">
                    CRM Comercial Interno
                </div>
            </div>

            <Suspense
                fallback={
                    <div className="text-muted-foreground animate-pulse font-semibold ds-case-default text-metadata-ui tracking-normal">
                        Carregando ambiente...
                    </div>
                }
            >
                <LoginForm />
            </Suspense>

            <div className="relative z-10 mt-12 bg-background text-metadata-ui font-medium text-muted-foreground tracking-normal select-none">
                © 2026 INFODIVE S.A. | Todos os direitos reservados
            </div>
        </div>
    );
}
