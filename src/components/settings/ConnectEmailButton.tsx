'use client';

import { Button } from '@/components/ui/button';
import { Mail, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

export function ConnectEmailButton() {
    const [loading, setLoading] = useState(false);

    const handleConnect = async () => {
        setLoading(true);
        try {
            const response = await fetch('/api/emails/connect', {
                credentials: 'same-origin',
            });
            const payload = (await response.json().catch(() => ({}))) as {
                url?: string;
                error?: string;
            };
            if (!response.ok || !payload.url) {
                throw new Error(payload.error || 'Não foi possível iniciar a conexão Microsoft.');
            }
            window.location.assign(payload.url);
        } catch (error: unknown) {
            toast.error(
                error instanceof Error && error.message
                    ? error.message
                    : 'Não foi possível iniciar a conexão Microsoft.',
            );
            setLoading(false);
        }
    };

    return (
        <Button
            onClick={handleConnect}
            disabled={loading}
            size="lg"
        >
            {loading ? (
                <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Conectando...
                </>
            ) : (
                <>
                    <Mail className="mr-2 h-4 w-4" />
                    Conectar Office 365
                </>
            )}
        </Button>
    );
}
