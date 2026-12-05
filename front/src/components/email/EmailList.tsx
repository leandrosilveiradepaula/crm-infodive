'use client';

import { useState } from 'react';
import { Search, Paperclip } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface Email {
    id: string;
    sender: {
        name: string;
        email: string;
        avatar?: string;
    };
    subject: string;
    preview: string;
    date: string;
    read: boolean;
    labels: string[];
    hasAttachment?: boolean;
}

interface EmailListProps {
    emails: Email[];
    selectedEmailId: string | null;
    onSelectEmail: (id: string) => void;
}

export function EmailList({ emails, selectedEmailId, onSelectEmail }: EmailListProps) {
    const [search,setSearch]=useState('');
    const filtered=emails.filter(email=>(email.subject+' '+email.sender.name+' '+email.sender.email+' '+email.preview).toLowerCase().includes(search.trim().toLowerCase()));
    return (
        <div className="flex flex-1 min-h-0 flex-col min-w-0 bg-card">
            {/* Header / Search */}
            <div className="p-2 border-b border-border flex items-center justify-between gap-2 shrink-0 bg-card">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                        placeholder="Pesquisar nesta página..."
                        aria-label="Pesquisar mensagens desta página"
                        value={search}
                        onChange={e=>setSearch(e.target.value)}
                        className="pl-9"
                    />
                </div>
            </div>

            {/* Email List */}
            <div className="ds-mail-message-scroll flex-1 min-h-0 overflow-y-auto">
                <div className="flex flex-col divide-y divide-border">
                    {filtered.length===0&&<p className="p-4 text-body-ui text-muted-foreground">Nenhuma mensagem nesta consulta.</p>}
                    {filtered.map((email) => (
                        <button
                            key={email.id}
                            type="button"
                            aria-pressed={selectedEmailId === email.id}
                            onClick={() => onSelectEmail(email.id)}
                            className={cn(
                                "ds-mail-message-row flex min-w-0 flex-col gap-1 text-left transition-colors focus-ring hover:bg-surface-subtle",
                                selectedEmailId === email.id
                                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                                    : "bg-card text-foreground"
                            )}
                        >
                            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 w-full">
                                <span className={cn(
                                    "ds-type-record min-w-0 break-words",
                                    !email.read && "text-foreground"
                                )}>
                                    {email.sender.name}
                                </span>
                                <span className="text-metadata-ui text-muted-foreground">
                                    {formatDistanceToNow(new Date(email.date), { addSuffix: true, locale: ptBR })}
                                </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                                <span className={cn(
                                    "ds-type-body min-w-0 break-words",
                                    !email.read ? "text-foreground" : "text-muted-foreground"
                                )}>
                                    {email.subject}
                                </span>
                                {email.hasAttachment && <Paperclip className="h-3 w-3 text-muted-foreground flex-shrink-0" />}
                            </div>

                            <p className="text-metadata-ui text-muted-foreground line-clamp-2">
                                {email.preview}
                            </p>

                            <div className="flex flex-wrap items-center gap-2 empty:hidden">
                                {!email.read && <Badge variant="secondary">Não lida</Badge>}
                                {email.labels.map(label => (
                                    <Badge key={label} variant="secondary" className="text-metadata-ui h-5 px-1.5 font-normal">
                                        {label}
                                    </Badge>
                                ))}
                            </div>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}
