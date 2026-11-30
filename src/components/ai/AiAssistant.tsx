import {useState,useRef,useEffect} from 'react';
import {Bot,Send,X,Loader2,RefreshCw} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {cn} from '@/lib/utils';
import {validAssistantSummary,type AssistantSummary} from '@/lib/assistant-summary';
import {runCRMConsultantChat} from '@/lib/gemini';
type Message={id:number;role:'user'|'assistant';content:string};
interface AiAssistantProps{isOpen:boolean;onClose:()=>void;initialQuery?:string|null;}
const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);
export const AiAssistant=({isOpen,onClose,initialQuery}:AiAssistantProps)=>{
    const [summary,setSummary]=useState<AssistantSummary|null>(null);
    const [available,setAvailable]=useState(false);
    const [loading,setLoading]=useState(false);
    const [error,setError]=useState('');
    const [messages,setMessages]=useState<Message[]>([]);
    const [inputValue,setInputValue]=useState('');
    const [isTyping,setIsTyping]=useState(false);
    const [confirmed,setConfirmed]=useState(false);
    const [revision,setRevision]=useState(0);
    const dialogRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const lock=useRef(false);
    const generation=useRef(0);
    const scrollRef=useRef<HTMLDivElement>(null);
    useEffect(()=>{
        if(!isOpen){generation.current++;return;}
        const previouslyFocused=document.activeElement instanceof HTMLElement?document.activeElement:null;
        inputRef.current?.focus();
        if(document.activeElement!==inputRef.current)dialogRef.current?.focus();
        const onDrawerKeyDown=(event:KeyboardEvent)=>{
            if (event.key === 'Escape'){event.preventDefault();onClose();return;}
            if (event.key !== 'Tab') return;
            const focusable=Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')||[]).filter(el=>el.getClientRects().length>0);
            if(!focusable.length){event.preventDefault();dialogRef.current?.focus();return;}
            const first=focusable[0],last=focusable[focusable.length-1];
            if(!dialogRef.current?.contains(document.activeElement)){event.preventDefault();first.focus();}
            else if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
            else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
        };
        document.addEventListener('keydown',onDrawerKeyDown);
        return ()=>{document.removeEventListener('keydown',onDrawerKeyDown);previouslyFocused?.focus();};
    },[isOpen,onClose]);
    useEffect(()=>{
        if(!isOpen)return;
        const controller=new AbortController();
        setSummary(null);setAvailable(false);setLoading(true);setError('');
        fetch('/api/assistant',{cache:'no-store',signal:controller.signal}).then(async response=>{
            const data=await response.json();
            if(!response.ok||data.success!==true||!validAssistantSummary(data.summary)||typeof data.externalEnabled!=='boolean')
                throw Error('Não foi possível consultar os indicadores.');
            if(!controller.signal.aborted){setSummary(data.summary);setAvailable(data.externalEnabled);}
        }).catch(()=>{if(!controller.signal.aborted)setError('Não foi possível consultar os indicadores reais.');})
          .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
        return ()=>controller.abort();
    },[isOpen,revision]);
    useEffect(()=>{
        if(isOpen){setInputValue((initialQuery||'').slice(0,1000));setConfirmed(false);setMessages([]);setIsTyping(false);lock.current=false;}
    },[isOpen,initialQuery]);
    useEffect(()=>{scrollRef.current?.scrollIntoView({block:'end'});},[messages]);
    async function handleSend(){
        const question=inputValue.trim();
        if(!available||!confirmed||!question||lock.current)return;
        const current=generation.current;
        lock.current=true;setIsTyping(true);setError('');setInputValue('');setConfirmed(false);
        setMessages(prev=>[...prev,{id:Date.now(),role:'user',content:question}]);
        try{
            const answer=await runCRMConsultantChat(question,true);
            if(generation.current===current)setMessages(prev=>[...prev,{id:Date.now(),role:'assistant',content:answer}]);
        }catch(err){if(generation.current===current)setError(err instanceof Error?err.message:'Resposta indisponível.');}
        finally{if(generation.current===current){setIsTyping(false);lock.current=false;}}
    }
    if(!isOpen)return null;
    return <>
        <button type="button" className="fixed inset-0 bg-foreground/20 backdrop-blur-sm z-40 lg:hidden" aria-label="Fechar assistente" onClick={onClose}/>
        <div ref={dialogRef} tabIndex={-1} role="dialog" aria-label="Assistente CRM" aria-modal="true" className={cn(
            "fixed top-0 right-0 h-full w-full sm:w-[400px] bg-background shadow-overlay-ui z-50 border-l border-border flex flex-col")}>
            <div className="p-4 border-b border-border bg-card flex items-center justify-between">
                <div className="flex items-center gap-3"><Bot className="size-6 text-primary" aria-hidden="true"/><div>
                    <h2 className="font-bold text-section-title">Assistente CRM</h2>
                    <p className="text-metadata-ui text-muted-foreground">Resumo comercial e análise opcional</p>
                </div></div>
                <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar Assistente CRM" title="Fechar Assistente CRM"><X aria-hidden="true"/></Button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                <section aria-label="Resumo dos dados do CRM" className="space-y-3">
                    <div className="flex items-center justify-between gap-2"><h3 className="text-body-ui font-semibold">Indicadores reais</h3>
                        <Button size="sm" variant="outline" disabled={loading||isTyping} onClick={()=>setRevision(n=>n+1)}><RefreshCw aria-hidden="true"/> Atualizar</Button></div>
                    {loading?<p role="status" className="text-body-ui text-muted-foreground">Consultando o CRM...</p>:summary?<div className="rounded-[var(--radius-panel)] border border-border bg-card p-3 space-y-2">
                        <dl className="grid grid-cols-2 gap-3 text-body-ui">
                            <div><dt className="text-muted-foreground">Pipeline aberto</dt><dd className="font-semibold break-words">{money(summary.pipeline)}</dd></div>
                            <div><dt className="text-muted-foreground">Valor ponderado</dt><dd className="font-semibold break-words">{money(summary.weighted)}</dd></div>
                            <div><dt className="text-muted-foreground">Oportunidades abertas</dt><dd className="font-semibold">{summary.open}</dd></div>
                            <div><dt className="text-muted-foreground">Ganhos no mês</dt><dd className="font-semibold break-words">{money(summary.wonThisMonth)}</dd></div>
                            <div><dt className="text-muted-foreground">Ganhos / perdas</dt><dd className="font-semibold">{summary.won} / {summary.lost}</dd></div>
                            <div><dt className="text-muted-foreground">Paradas há mais de 14 dias</dt><dd className="font-semibold">{summary.stagnant}</dd></div>
                        </dl>
                        <p className="text-metadata-ui text-muted-foreground">Fonte: oportunidades do seu escopo. Valores comerciais, não faturamento. Consulta: {new Date(summary.asOf).toLocaleString('pt-BR')}</p>
                    </div>:null}
                    {error&&<p role="alert" className="text-body-ui bg-destructive-subtle text-destructive-readable rounded-[var(--radius-control)] p-2">{error}</p>}
                    {!loading&&summary&&<p className={cn("rounded-[var(--radius-control)] p-2 text-body-ui",available?'bg-success-subtle text-success-readable':'bg-muted text-muted-foreground')}>
                        {available?'Processamento externo autorizado na configuração; conexão ainda não verificada.':'Perguntas por IA externa não habilitadas. O resumo local funciona sem modelo externo.'}
                    </p>}
                </section>
                {messages.map(msg=><div key={msg.id+'-'+msg.role} className={cn("rounded-[var(--radius-panel)] p-3 whitespace-pre-wrap break-words text-body-ui",msg.role==='user'?'bg-primary text-primary-foreground':'bg-muted text-foreground')}>
                    <p className="font-semibold">{msg.role==='user'?'Pergunta':'Resposta externa — revise'}</p>{msg.content}
                </div>)}
                {isTyping&&<p role="status" className="text-body-ui text-muted-foreground"><Loader2 className="inline size-4 animate-spin" aria-hidden="true"/> Processando pergunta...</p>}
                <div ref={scrollRef}/>
            </div>
            <div className="p-4 border-t border-border bg-background space-y-2">
                <label className="block text-label-ui">Pergunta para análise
                    <Input ref={inputRef} value={inputValue} maxLength={1000} disabled={!available||isTyping}
                        onChange={e=>setInputValue(e.target.value)} aria-label="Mensagem para Assistente CRM"
                        placeholder="Pergunte sobre os indicadores..." className="mt-1"/>
                </label>
                {available&&<label className="flex gap-2 items-start text-body-ui"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={isTyping}/>
                    Autorizo enviar esta pergunta e os indicadores agregados ao provedor externo. Não inclua dados pessoais ou segredos.</label>}
                <Button className="w-full" onClick={handleSend} disabled={!available||!confirmed||!inputValue.trim()||isTyping} aria-label="Enviar mensagem ao Assistente CRM"><Send aria-hidden="true"/> Enviar pergunta</Button>
                <p className="text-metadata-ui text-muted-foreground">O assistente não altera registros, não envia e-mails e não executa ações comerciais.</p>
            </div>
        </div>
    </>;
};
