'use client';
import { useState,useRef,type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription,DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { sendMail } from '@/api-clients/mail';
import { RpcClientError } from '@/api-clients/rpc-client';
interface Props{isOpen:boolean;onClose:()=>void;replyTo?:{email:string;subject:string};onAccepted?:()=>void;}
export function ComposeEmailModal({isOpen,onClose,replyTo,onAccepted}:Props){
    const [to,setTo]=useState(replyTo?.email||'');
    const [subject,setSubject]=useState(replyTo?('Re: '+replyTo.subject).slice(0,998):'');
    const [body,setBody]=useState('');
    const [sending,setSending]=useState(false);
    const [error,setError]=useState('');
    const lock=useRef(false);
    const attempt=useRef<{content:string;key:string}|null>(null);
    async function send(event:FormEvent){
        event.preventDefault();
        if(lock.current)return;
        lock.current=true;setSending(true);setError('');
        const message={to,subject,body};
        const content=JSON.stringify(message);
        if(attempt.current?.content!==content)attempt.current={content,key:crypto.randomUUID()};
        try{
            await sendMail(message,attempt.current.key);
            toast.success('Envio aceito pela Microsoft. A entrega ainda não foi confirmada.');
            onAccepted?.();onClose();
        }catch(err){
            // Without an answer from the CRM the key is kept, so trying again cannot send twice.
            if(err instanceof RpcClientError&&err.code!=='CRM_INTERNAL')attempt.current=null;
            setError(err instanceof Error?err.message:'Envio não confirmado. Confira a pasta Enviados antes de repetir.');
        }
        finally{lock.current=false;setSending(false);}
    }
    return <Dialog open={isOpen} onOpenChange={open=>{if(!open&&!sending)onClose();}}>
        <DialogContent showCloseButton={!sending} className="max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogHeader><DialogTitle>{replyTo?'Responder por e-mail':'Nova Mensagem'}</DialogTitle>
                <DialogDescription>Revise o destinatário e o texto antes de enviar. O envio será realizado pela conta Office 365 conectada. {replyTo?'Esta resposta é uma nova mensagem, sem vínculo de conversa automático.':''}</DialogDescription></DialogHeader>
            <form onSubmit={send} className="space-y-3">
                <label className="block space-y-1 text-label-ui">Para<Input type="email" value={to} onChange={e=>setTo(e.target.value)} required maxLength={320} disabled={sending}/></label>
                <label className="block space-y-1 text-label-ui">Assunto<Input value={subject} onChange={e=>setSubject(e.target.value)} required maxLength={998} disabled={sending}/></label>
                <label className="block space-y-1 text-label-ui">Mensagem<Textarea value={body} onChange={e=>setBody(e.target.value)} required rows={10} maxLength={100000} disabled={sending}/></label>
                {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
                <DialogFooter><Button type="button" variant="outline" onClick={onClose} disabled={sending}>Cancelar</Button><Button type="submit" disabled={sending||!to.trim()||!subject.trim()||!body.trim()}>{sending?'Enviando...':'Enviar'}</Button></DialogFooter>
            </form>
        </DialogContent>
    </Dialog>;
}
