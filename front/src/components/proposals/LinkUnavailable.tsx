import React from 'react';
import { FileText } from 'lucide-react';

export function LinkUnavailable({ title, message }: { title: string; message: string }) {
    return (
        <main className="min-h-screen flex items-center justify-center bg-surface-highlight">
            <div role="alert" className="text-center max-w-md p-4">
                <FileText aria-hidden="true" className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
                <h1 className="text-page-title font-bold mb-2">{title}</h1>
                <p className="text-muted-foreground">{message}</p>
            </div>
        </main>
    );
}
