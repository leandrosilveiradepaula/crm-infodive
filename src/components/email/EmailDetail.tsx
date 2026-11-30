'use client';
import { Reply,ArrowLeft,Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import type { MailMessage } from '@/types/mail';

export function EmailDetail({email,onBack,onReply}:{email:MailMessage|null;onBack?:()=>void;onReply?:()=>void}){
    if(!email)return <div className="flex-1 flex items-center justify-center p-8 text-center text-muted-foreground bg-background">
        <p>Selecione um e-mail para ler.</p>
    </div>;
    return <div className="flex flex-col h-full bg-background overflow-hidden">
        <div className="flex items-center justify-between gap-2 p-4 border-b border-border">
            {onBack&&<Button variant="ghost" onClick={onBack} className="md:hidden"><ArrowLeft/> Voltar</Button>}
            <span className="text-metadata-ui text-muted-foreground">{new Date(email.date).toLocaleString('pt-BR')}</span>
            {onReply&&<Button variant="outline" size="sm" onClick={onReply}><Reply/> Responder</Button>}
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-4">
            <h1 className="text-page-title font-bold break-words">{email.subject}</h1>
            <div className="text-body-ui break-words"><p className="font-medium">{email.sender.name}</p><p className="text-muted-foreground">{email.sender.email}</p></div>
            <Separator/>
            {email.truncated&&<p role="status" className="text-body-ui text-muted-foreground">Conteúdo limitado a 200.000 caracteres.</p>}
            <article aria-label="Corpo da mensagem" className="text-body-ui text-foreground leading-relaxed whitespace-pre-wrap break-words">{email.body}</article>
            {email.hasAttachment&&<p className="flex items-center gap-2 text-metadata-ui text-muted-foreground"><Paperclip className="size-4"/> Mensagem contém anexos. Consulte o Outlook para abri-los.</p>}
        </div>
    </div>;
}
