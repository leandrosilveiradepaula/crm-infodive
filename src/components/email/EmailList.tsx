'use client';

import { useState } from 'react';
import { Search, Paperclip } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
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
        <div className="flex-1 flex flex-col min-w-0 border-r border-border bg-card">
            {/* Header / Search */}
            <div className="p-2 border-b border-border flex items-center justify-between gap-2 sticky top-0 bg-card z-10">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                        placeholder="Pesquisar nesta página..."
                        aria-label="Pesquisar mensagens desta página"
                        value={search}
                        onChange={e=>setSearch(e.target.value)}
                        className="pl-9 bg-accent/50 border-transparent focus:bg-background transition-colors"
                    />
                </div>
            </div>

            {/* Email List */}
            <ScrollArea className="flex-1">
                <div className="flex flex-col gap-0.5 p-2">
                    {filtered.length===0&&<p className="p-4 text-body-ui text-muted-foreground">Nenhuma mensagem nesta consulta.</p>}
                    {filtered.map((email) => (
                        <button
                            key={email.id}
                            onClick={() => onSelectEmail(email.id)}
                            className={cn(
                                "flex flex-col gap-1 p-2.5 rounded-[var(--radius-control)] border text-left transition-colors focus-ring hover:bg-surface-subtle",
                                selectedEmailId === email.id
                                    ? "bg-sidebar-primary border-border text-sidebar-primary-foreground"
                                    : "bg-card border-transparent hover:border-border"
                            )}
                        >
                            <div className="flex items-center justify-between w-full">
                                <span className={cn(
                                    "font-semibold text-body-ui truncate pr-2",
                                    !email.read && "text-foreground"
                                )}>
                                    {email.sender.name}
                                </span>
                                <span className="text-metadata-ui text-muted-foreground whitespace-nowrap">
                                    {formatDistanceToNow(new Date(email.date), { addSuffix: true, locale: ptBR })}
                                </span>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                                <span className={cn(
                                    "text-metadata-ui truncate font-medium",
                                    !email.read ? "text-foreground" : "text-muted-foreground"
                                )}>
                                    {email.subject}
                                </span>
                                {email.hasAttachment && <Paperclip className="h-3 w-3 text-muted-foreground flex-shrink-0" />}
                            </div>

                            <p className="text-metadata-ui text-muted-foreground line-clamp-2">
                                {email.preview}
                            </p>

                            <div className="flex items-center gap-2 mt-1">
                                {email.labels.map(label => (
                                    <Badge key={label} variant="secondary" className="text-metadata-ui h-5 px-1.5 font-normal">
                                        {label}
                                    </Badge>
                                ))}
                            </div>
                        </button>
                    ))}
                </div>
            </ScrollArea>
        </div>
    );
}
