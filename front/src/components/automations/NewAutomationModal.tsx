'use client';

import React, { useRef, useState } from 'react';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import {
    X,
    Zap,
    ArrowRight,
    ArrowLeft,
    Bell,
    RefreshCw,
    UserPlus,
    Settings,
    CheckCircle2,
    Plus,
    Trash2,
    type LucideIcon
} from 'lucide-react';
import type { Action, TriggerType, ActionType, Automation, Condition } from '@crm/back/contracts/automation';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ThemeSelect } from '@/components/ui/theme/ThemeComponents';

interface NewAutomationModalProps {
    onClose: () => void;
    onSave: (automation: Partial<Automation>) => Promise<void>;
    initialData?: Partial<Automation>;
}

export const NewAutomationModal = ({ onClose, onSave, initialData }: NewAutomationModalProps) => {
    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const opener = useRef<HTMLElement | null>(null);
    useDialogBackgroundInert(true);

    const [formData, setFormData] = useState<Partial<Automation>>({
        name: initialData?.name || '',
        description: initialData?.description || '',
        category: initialData?.category || 'followup',
        enabled: false,
        conditions: initialData?.conditions || [],
        revision: initialData?.revision,
        trigger: initialData?.trigger || {
            type: 'deal_created',
            config: {}
        },
        actions: initialData?.actions || [
            {
                type: 'create_task',
                config: { title: '' }
            }
        ]
    });

    const categories: ReadonlyArray<{
        id: Automation['category'];
        label: string;
        icon: LucideIcon;
        color: string;
        bg: string;
    }> = [
        { id: 'followup', label: 'Follow-up', icon: RefreshCw, color: 'text-primary', bg: 'bg-primary/10' },
        { id: 'alert', label: 'Alerta', icon: Bell, color: 'text-warning-readable', bg: 'bg-warning-subtle' },
        { id: 'welcome', label: 'Boas-vindas', icon: UserPlus, color: 'text-success-readable', bg: 'bg-success-subtle' },
        { id: 'custom', label: 'Personalizada', icon: Settings, color: 'text-foreground', bg: 'bg-info-subtle' },
    ];

    const triggerTypes: { id: TriggerType; label: string; desc: string }[] = [
        { id: 'deal_created', label: 'Oportunidade Criada', desc: 'Sempre que um novo deal entrar no pipeline' },
        { id: 'deal_moved', label: 'Oportunidade Movida', desc: 'Quando um deal mudar de estágio' },
        { id: 'time_based', label: 'Revisão diária', desc: 'Oportunidades abertas que atendem às condições, quando o executor diário estiver ativo' },
    ];

    const actionTypes: { id: ActionType; label: string; desc: string }[] = [
        { id: 'create_task', label: 'Criar Tarefa', desc: 'Cria uma tarefa pendente para o responsável, com prioridade e vencimento configuráveis' },
    ];

    const conditions = formData.conditions ?? [];
    const changeCondition = (idx:number, patch:Partial<Condition>) => setFormData(prev=>({...prev,conditions:(prev.conditions??[]).map((item,i)=>i===idx?{...item,...patch}:item)}));
    const scheduleValid=formData.trigger?.type!=='time_based'||(conditions.length>0&&typeof formData.trigger.config.dailyAt==='string'&&/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(formData.trigger.config.dailyAt));
    const conditionsValid=scheduleValid&&conditions.length<=5&&conditions.every(c=>c.logic==='AND'&&
        (c.field==='stage'?['equals','not_equals'].includes(c.operator)&&typeof c.value==='string'&&['qualification','proposal','negotiation','won','lost'].includes(c.value):
        ['value','probability'].includes(c.field)&&['equals','not_equals','greater_than','less_than'].includes(c.operator)&&typeof c.value==='number'&&Number.isFinite(c.value)&&c.value>=0&&c.value<=(c.field==='probability'?100:999999999999999)));
    const actionsValid = !!formData.actions?.length && formData.actions.length<=5 &&
        formData.actions.every(action=>action.type==='create_task' && !!action.config.title?.trim() &&
            action.config.title.length<=500 && (action.config.description?.length??0)<=4000 &&
            ['low','medium','high','urgent'].includes(action.config.priority??'medium')&&Number.isInteger(action.config.dueDays??0)&&(action.config.dueDays??0)>=0&&(action.config.dueDays??0)<=365);
    const handleNext = () => setStep(s => s + 1);
    const handleBack = () => setStep(s => s - 1);

    const handleSubmit = async () => {
        if (loading || !actionsValid || !conditionsValid) return;
        setLoading(true);
        setSaveError(null);
        try {
            await onSave({
                ...formData,
                id: initialData?.id,
                revision: initialData?.revision
            });
            onClose();
        } catch(error) {
            setSaveError(error instanceof Error?error.message:'Gravação não confirmada.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open onOpenChange={open => { if (!open && !loading) onClose(); }}>
            <DialogContent
                showCloseButton={false}
                className="flex w-[calc(100%_-_2rem)] max-w-2xl max-h-[90dvh] flex-col gap-0 overflow-hidden bg-card p-0"
                onInteractOutside={event => event.preventDefault()}
                onEscapeKeyDown={event => { if (loading) event.preventDefault(); }}
                onOpenAutoFocus={() => {
                    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
                }}
                onCloseAutoFocus={event => {
                    event.preventDefault();
                    const target = opener.current;
                    if (target?.isConnected) requestAnimationFrame(() => target.focus());
                }}
            >
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border bg-surface-subtle p-4 sm:px-6">
                    <div className="min-w-0">
                        <DialogTitle className="leading-snug">
                            {initialData?.id ? 'Editar Fluxo de Trabalho' : 'Novo Fluxo de Trabalho'}
                        </DialogTitle>
                        <DialogDescription className="mt-1">Passo {step} de 3 · {step === 1 ? 'Identificação' : step === 2 ? 'Gatilho' : 'Ações'}</DialogDescription>
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label="Fechar editor de fluxo" onClick={onClose} disabled={loading}>
                        <X aria-hidden="true" />
                    </Button>
                </div>

                {/* Progress Bar */}
                <div aria-hidden="true" className="h-1 shrink-0 bg-muted">
                    <div
                        className="h-full bg-primary transition-all duration-500"
                        style={{ width: `${(step / 3) * 100}%` }}
                    />
                </div>

                {/* Step Content */}
                <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
                    {step === 1 && (
                        <div className="space-y-5">
                            <div>
                                <h3 className="mb-3 text-section-title font-semibold text-foreground">Informações básicas</h3>
                                <div className="space-y-3">
                                    <div className="space-y-1">
                                        <label htmlFor="automation-name" className="text-label-ui font-medium text-foreground">Nome da automação</label>
                                        <Input
                                            id="automation-name"
                                            maxLength={250}
                                            type="text"
                                            placeholder="Ex.: Primeiro contato"
                                            value={formData.name}
                                            onChange={e => setFormData({ ...formData, name: e.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label htmlFor="automation-description" className="text-label-ui font-medium text-foreground">Descrição</label>
                                        <Textarea
                                            id="automation-description"
                                            maxLength={4000}
                                            placeholder="Descreva o que este fluxo faz"
                                            value={formData.description}
                                            onChange={e => setFormData({ ...formData, description: e.target.value })}
                                        />
                                    </div>
                                </div>
                            </div>

                            <div>
                                <h3 className="mb-3 text-section-title font-semibold text-foreground">Categoria</h3>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    {categories.map(cat => (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            aria-pressed={formData.category === cat.id}
                                            onClick={() => setFormData({ ...formData, category: cat.id })}
                                            className={`focus-ring flex items-center gap-3 p-3 rounded-[var(--radius-control)] border transition-colors ${formData.category === cat.id
                                                ? 'bg-primary/10 border-primary/40 shadow-card-ui shadow-primary/5'
                                                : 'bg-muted/50 border-transparent hover:border-border'
                                                }`}
                                        >
                                            <div className={`p-3 rounded-[var(--radius-panel)] ${cat.bg}`}>
                                                <cat.icon className={`h-5 w-5 ${cat.color}`} />
                                            </div>
                                            <span className={`font-bold ${formData.category === cat.id ? 'text-foreground' : 'text-muted-foreground'}`}>
                                                {cat.label}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-5">
                            <div>
                                <h3 className="mb-3 text-section-title font-semibold text-foreground">Quando este fluxo inicia?</h3>
                                <div className="space-y-4">
                                    {triggerTypes.map(type => (
                                        <button
                                            key={type.id}
                                            type="button"
                                            aria-pressed={formData.trigger?.type === type.id}
                                            onClick={() => setFormData({
                                                ...formData,
                                                trigger: formData.trigger?.type === type.id ? formData.trigger : { type: type.id, config: type.id==='time_based'?{dailyAt:'09:00'}:{} }
                                            })}
                                            className={`focus-ring w-full flex items-start text-left gap-3 p-3 rounded-[var(--radius-control)] border transition-colors ${formData.trigger?.type === type.id
                                                ? 'bg-primary/10 border-primary/40'
                                                : 'bg-muted/50 border-transparent hover:border-border'
                                                }`}
                                        >
                                            <div className={`mt-1 h-5 w-5 rounded-full border-2 flex items-center justify-center transition-all ${formData.trigger?.type === type.id
                                                ? 'border-primary bg-primary'
                                                : 'border-muted-foreground/30'
                                                }`}>
                                                {formData.trigger?.type === type.id && <div className="h-2 w-2 bg-primary-foreground rounded-full" />}
                                            </div>
                                            <div>
                                                <h4 className={`font-semibold ${formData.trigger?.type === type.id ? 'text-foreground' : 'text-muted-foreground'}`}>
                                                    {type.label}
                                                </h4>
                                                <p className="text-body-ui text-muted-foreground mt-0.5">{type.desc}</p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                            {formData.trigger?.type==='time_based'&&<div className="space-y-2">
                                <label className="block text-label-ui">Horário diário (Brasília)<Input className="mt-1" type="time" value={formData.trigger.config.dailyAt??''} onChange={e=>setFormData(prev=>({...prev,trigger:{type:'time_based',config:{dailyAt:e.target.value}}}))}/></label>
                                <p className="text-body-ui text-muted-foreground">Obrigatório configurar ao menos uma condição. Apenas oportunidades abertas. Uma avaliação por oportunidade e fluxo a cada dia, sem repetir tarefas pendentes. Depende do executor externo; ativar o fluxo não inicia esse serviço.</p>
                            </div>}
                            <section className="space-y-3 border-t border-border pt-4" aria-label="Condições do fluxo">
                                <h3 className="text-section-title font-semibold text-foreground">Condições (opcionais)</h3>
                                <p className="text-body-ui text-muted-foreground">Todas devem ser atendidas pelos dados da oportunidade no momento do evento. Sem condições, o fluxo é elegível em qualquer evento deste tipo.</p>
                                {conditions.map((condition,idx)=><div key={idx} className="space-y-3 rounded-[var(--radius-panel)] border border-border bg-card p-3">
                                    <label className="block text-label-ui">Campo da condição {idx+1}
                                        <ThemeSelect className="mt-1" value={condition.field} onChange={e=>changeCondition(idx,{field:e.target.value,operator:'equals',value:e.target.value==='stage'?'qualification':0})}>
                                            <option value="stage">Etapa</option><option value="value">Valor registrado</option><option value="probability">Probabilidade (%)</option>
                                        </ThemeSelect>
                                    </label>
                                    <label className="block text-label-ui">Comparação {idx+1}
                                        <ThemeSelect className="mt-1" value={condition.operator} onChange={e=>changeCondition(idx,{operator:e.target.value as Condition['operator']})}>
                                            <option value="equals">Igual a</option><option value="not_equals">Diferente de</option>
                                            {condition.field!=='stage'&&<><option value="greater_than">Maior que</option><option value="less_than">Menor que</option></>}
                                        </ThemeSelect>
                                    </label>
                                    <label className="block text-label-ui">Valor da condição {idx+1}
                                        {condition.field==='stage'?<ThemeSelect className="mt-1" value={typeof condition.value==='string'?condition.value:''} onChange={e=>changeCondition(idx,{value:e.target.value})}>
                                            <option value="qualification">Qualificação</option><option value="proposal">Proposta</option><option value="negotiation">Negociação</option><option value="won">Ganho</option><option value="lost">Perdido</option>
                                        </ThemeSelect>:<Input className="mt-1" type="number" min={0} max={condition.field==='probability'?100:999999999999999} step="any" value={typeof condition.value==='number'||typeof condition.value==='string'?condition.value:''} onChange={e=>changeCondition(idx,{value:e.target.value===''?null:Number(e.target.value)})}/>}
                                    </label>
                                    <div className="flex justify-end"><RowActionsMenu label={`Ações da condição ${idx+1}`} actions={[
                                        {label:'Remover condição',ariaLabel:`Remover condição ${idx+1}`,icon:Trash2,destructive:true,onAction:()=>setFormData(prev=>({...prev,conditions:(prev.conditions??[]).filter((_,i)=>i!==idx)}))}
                                    ]} /></div>
                                </div>)}
                                <Button type="button" variant="outline" disabled={conditions.length>=5} onClick={()=>setFormData(prev=>({...prev,conditions:[...(prev.conditions??[]),{field:'stage',operator:'equals',value:'qualification',logic:'AND'}]}))}>Adicionar condição</Button>
                            </section>
                        </div>
                    )}

                    {step === 3 && (
                        <div className="space-y-5">
                            <h3 className="text-section-title font-semibold text-foreground">O que deve acontecer?</h3>

                             <div className="space-y-6">
                                {/* Trigger Visual Badge */}
                                <div className="flex flex-col items-center">
                                    <div className="bg-primary/10 border border-primary/20 px-6 py-3 rounded-[var(--radius-panel)] flex items-center gap-4 shadow-card-ui shadow-primary/5">
                                        <div className="h-8 w-8 rounded-[var(--radius-panel)] bg-primary flex items-center justify-center">
                                            <Zap className="h-4 w-4 text-primary-foreground" />
                                        </div>
                                        <div>
                                            <p className="text-metadata-ui font-medium text-foreground">Gatilho selecionado</p>
                                            <p className="text-body-ui font-bold text-foreground">
                                                {triggerTypes.find(t => t.id === formData.trigger?.type)?.label || 'Início'}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="h-10 w-0.5 bg-border" />
                                </div>

                                {formData.actions?.map((action, idx) => (
                                    <div key={idx} className="bg-muted/30 p-5 rounded-[var(--radius-panel)] border border-border relative group hover:border-primary/20 transition-all">
                                        <div className="absolute right-3 top-3">
                                            <RowActionsMenu label={`Opções da ação ${idx + 1}`} actions={[
                                                {label:'Remover ação',ariaLabel:`Remover ação ${idx + 1}`,icon:Trash2,destructive:true,onAction:()=>{
                                                    const newActions = [...(formData.actions || [])];
                                                    newActions.splice(idx, 1);
                                                    setFormData({ ...formData, actions: newActions });
                                                }}
                                            ]} />
                                        </div>

                                        <div className="grid grid-cols-1 gap-6">
                                            <div>
                                                <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pr-9">
                                                    <p className="text-label-ui font-semibold text-foreground">Ação {idx + 1}</p>
                                                    {initialData && (
                                                        <span className="text-metadata-ui font-medium bg-surface-subtle text-foreground px-2 py-0.5 rounded-full">Configuração inicial</span>
                                                    )}
                                                </div>
                                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                    {actionTypes.map(type => (
                                                        <button
                                                            key={type.id}
                                                            type="button"
                                                            aria-pressed={action.type === type.id}
                                                            onClick={() => {
                                                                const newActions = [...(formData.actions || [])];
                                                                newActions[idx] = { ...newActions[idx], type: type.id };
                                                                setFormData({ ...formData, actions: newActions });
                                                            }}
                                                            className={`focus-ring p-3 rounded-[var(--radius-control)] border text-body-ui font-medium transition-colors ${action.type === type.id
                                                                ? 'bg-primary/10 border-primary text-foreground'
                                                                : 'bg-card border-transparent text-muted-foreground hover:border-border'
                                                                }`}
                                                        >
                                                            {type.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            <div>
                                                <label htmlFor={`automation-action-title-${idx}`} className="mb-2 block text-label-ui font-medium text-foreground">Assunto ou título da ação {idx + 1}</label>
                                                <Input
                                                    id={`automation-action-title-${idx}`}
                                                    maxLength={500}
                                                    type="text"
                                                    placeholder="Assunto ou título"
                                                    value={action.config.title || ''}
                                                    onChange={e => {
                                                        const newActions = [...(formData.actions || [])];
                                                        newActions[idx] = { ...newActions[idx], config: { ...newActions[idx].config, title: e.target.value } };
                                                        setFormData({ ...formData, actions: newActions });
                                                    }}
                                                />
                                                <label htmlFor={`automation-action-description-${idx}`} className="mt-3 mb-2 block text-label-ui font-medium text-foreground">Descrição da tarefa {idx+1} (opcional)</label>
                                                <Textarea id={`automation-action-description-${idx}`} maxLength={4000}
                                                    value={action.config.description||''} onChange={e=>{
                                                        const newActions=[...(formData.actions||[])];
                                                        newActions[idx]={...newActions[idx],config:{...newActions[idx].config,description:e.target.value}};
                                                        setFormData({...formData,actions:newActions});
                                                    }}/>
                                                <label className="mt-3 block text-label-ui">Prioridade da tarefa {idx+1}
                                                    <ThemeSelect className="mt-1" value={action.config.priority??'medium'} onChange={e=>{
                                                        const newActions=[...(formData.actions??[])];newActions[idx]={...action,config:{...action.config,priority:e.target.value as 'low'|'medium'|'high'|'urgent'}};
                                                        setFormData({...formData,actions:newActions});
                                                    }}><option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option><option value="urgent">Urgente</option></ThemeSelect>
                                                </label>
                                                <label className="mt-3 block text-label-ui">Vencimento da tarefa {idx+1} (dias corridos após o evento)
                                                    <Input className="mt-1" type="number" min={0} max={365} step={1} value={action.config.dueDays??0} onChange={e=>{
                                                        const newActions=[...(formData.actions??[])];newActions[idx]={...action,config:{...action.config,dueDays:e.target.value===''?-1:Number(e.target.value)}};
                                                        setFormData({...formData,actions:newActions});
                                                    }}/>
                                                </label>
                                            </div>
                                        </div>
                                    </div>
                                ))}

                                <button
                                    onClick={() => {
                                        const newActions: Action[] = [...(formData.actions || []), { type: 'create_task', config: { title: '' } }];
                                        setFormData({ ...formData, actions: newActions });
                                    }}
                                    type="button"
                                    disabled={(formData.actions?.length??0)>=5}
                                    className="focus-ring w-full p-3 border border-dashed border-border rounded-[var(--radius-control)] text-body-ui font-medium text-foreground hover:border-primary/40 transition-colors flex items-center justify-center gap-2 group"
                                >
                                    <Plus className="h-4 w-4 group-hover:rotate-90 transition-all" /> Adicionar ação
                                </button>
                            </div>

                            <div className="bg-primary/5 p-6 rounded-[var(--radius-panel)] border border-primary/10 flex items-center gap-4">
                                <div className="h-10 w-10 rounded-[var(--radius-panel)] bg-primary flex items-center justify-center">
                                    <CheckCircle2 className="h-5 w-5 text-primary-foreground" />
                                </div>
                                <p className="text-body-ui text-muted-foreground font-medium">
                                    O fluxo será salvo pausado. Revise e ative-o na lista para novos eventos. {formData.trigger?.type==='time_based'?'A revisão diária depende do executor externo configurado; não há recuperação de dias anteriores.':'A tarefa é criada no evento e pode ter vencimento futuro.'} Não há envio externo.
                                </p>
                            </div>
                        </div>
                    )}
                </div>

                {saveError && (
                    <p role="alert" className="shrink-0 border-t border-border bg-destructive-subtle px-4 py-3 text-body-ui text-destructive-readable sm:px-6">
                        {saveError} Suas alterações permanecem no formulário.
                    </p>
                )}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-card p-4 sm:px-6">
                    <Button type="button" variant="outline" onClick={step === 1 ? onClose : handleBack} disabled={loading}>
                        {step === 1 ? 'Cancelar' : <><ArrowLeft aria-hidden="true" /> Voltar</>}
                    </Button>
                    <Button type="button" onClick={step === 3 ? handleSubmit : handleNext} disabled={loading || (step === 1 && !formData.name?.trim()) || (step===2 && !conditionsValid) || (step===3 && (!actionsValid || !conditionsValid))}>
                        {loading ? 'Salvando...' : step === 3 ? (
                            <>{initialData?.id ? 'Salvar alterações' : 'Salvar fluxo'} <CheckCircle2 aria-hidden="true" /></>
                        ) : (
                            <>Próximo <ArrowRight aria-hidden="true" /></>
                        )}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
};
