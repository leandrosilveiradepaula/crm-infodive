'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { Typography } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import {
    Sparkles, Phone, Mail, Users, CheckSquare, Check, X, Loader2,
    ChevronDown, ChevronUp, Zap, ArrowRight, RefreshCw
} from 'lucide-react';
import type { AiActivitySuggestion } from '@/types/ai-suggestion';
import { getSuggestions, acceptSuggestion, dismissSuggestion } from '@/api-clients/activities';
import { toast } from 'sonner';

interface AiSuggestionsPanelProps {
    onAccepted?: () => void;
    compact?: boolean;
    dealId?: string;
    maxItems?: number;
    footer?: ReactNode;
}

export function AiSuggestionsPanel({ onAccepted, compact = false, dealId, maxItems, footer }: AiSuggestionsPanelProps) {
    const [suggestions, setSuggestions] = useState<AiActivitySuggestion[]>([]);
    const [loading, setLoading] = useState(true);
    const [lookupError,setLookupError]=useState(false);
    const [canManage,setCanManage]=useState(false);
    const [generating, setGenerating] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());

    const handleGenerate = async () => {
        setGenerating(true);
        try {
            const res = await fetch('/api/gemini/suggest-activities', { 
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ force: true, ...(dealId?{dealId}:{}) })
            });
            if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));
                throw new Error(errorData.error || 'Failed to generate');
            }
            const result=await res.json();
            if(result.success!==true||result.source!=='commercial_rules_v1'||!Array.isArray(result.suggestions)||!Number.isSafeInteger(result.created))throw Error('Geração não confirmada.');
            setSuggestions(result.suggestions);setCanManage(result.canManage===true);setLookupError(false);
            toast.success(result.created+' nova(s) recomendação(ões) por regras comerciais.');
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : undefined;
            toast.error(message || 'Erro ao gerar sugestões. Tente novamente.');

        } finally {
            setGenerating(false);
        }
    };

    const handleAccept = async (id: string) => {
        setProcessingIds(prev => new Set(prev).add(id));
        try {
            const receipt=await acceptSuggestion(id);
            if(receipt.success!==true||receipt.id!==id||receipt.status!=='accepted'||!receipt.activityId)throw Error('Aceite não confirmado.');
            setSuggestions(prev => prev.filter(s => s.id !== id));
            toast.success('Atividade criada com sucesso!');
            onAccepted?.();
        } catch {
            toast.error('Erro ao aceitar sugestão');
        } finally {
            setProcessingIds(prev => {
                const next = new Set(prev);
                next.delete(id);
                return next;
            });
        }
    };

    const handleDismiss = async (id: string) => {
        setProcessingIds(prev => new Set(prev).add(id));
        try {
            const receipt=await dismissSuggestion(id);
            if(receipt.success!==true||receipt.id!==id||receipt.status!=='dismissed')throw Error('Descarte não confirmado.');
            setSuggestions(prev => prev.filter(s => s.id !== id));
        } catch {
            toast.error('Erro ao dispensar sugestão');
        } finally {
            setProcessingIds(prev => {
                const next = new Set(prev);
                next.delete(id);
                return next;
            });
        }
    };

    useEffect(() => {
        let active = true;
        Promise.resolve().then(async () => {
            if (!active) return;
            setLoading(true);
            setLookupError(false);
            try {
                const data = await getSuggestions(dealId);
                if (!active) return;
                setSuggestions(data.suggestions);
                setCanManage(data.canManage);
            } catch {
                if (active) setLookupError(true);
            } finally {
                if (active) setLoading(false);
            }
        });
        return () => {
            active = false;
        };
    }, [dealId]);

    const getTypeIcon = (type: string) => {
        switch (type) {
            case 'call': return Phone;
            case 'email': return Mail;
            case 'meeting': return Users;
            default: return CheckSquare;
        }
    };

    const getTypeLabel = (type: string) => {
        switch (type) {
            case 'call': return 'Ligação';
            case 'email': return 'E-mail';
            case 'meeting': return 'Reunião';
            default: return 'Tarefa';
        }
    };

    const getTypeColor = (type: string) => {
        switch (type) {
            case 'call': return 'text-foreground bg-surface-subtle border-border';
            case 'email': return 'text-foreground bg-surface-subtle border-border';
            case 'meeting': return 'text-foreground bg-surface-subtle border-border';
            default: return 'text-foreground bg-surface-subtle border-border';
        }
    };

    const getPriorityColor = (priority: string) => {
        switch (priority) {
            case 'urgent': return 'text-foreground bg-destructive-subtle border-destructive/30';
            case 'high': return 'text-foreground bg-warning-subtle border-warning/30';
            case 'medium': return 'text-foreground bg-surface-subtle border-border';
            default: return 'text-foreground bg-surface-subtle border-border';
        }
    };

    const getPriorityLabel = (priority: string) => {
        switch (priority) {
            case 'urgent': return 'Urgente';
            case 'high': return 'Alta';
            case 'medium': return 'Média';
            default: return 'Baixa';
        }
    };

    const displaySuggestions = maxItems ? suggestions.slice(0, maxItems) : suggestions;

    if (loading) {
        return (
            <div className={`${compact ? 'ds-dashboard-widget' : 'bg-card border border-border rounded-[var(--radius-panel)] p-4'} animate-pulse`}>
                <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-[var(--radius-panel)] bg-primary/10" />
                    <Typography as="h2" variant="sectionTitle" data-slot={compact ? 'dashboard-widget-title' : 'typography'}>Recomendações comerciais</Typography>
                </div>
                <div className="space-y-3">
                    {(compact ? [1] : [1, 2, 3]).map(i => (
                        <div key={i} className="h-20 bg-muted/50 rounded-[var(--radius-panel)]" />
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className={`${compact ? 'ds-dashboard-widget' : 'bg-card border border-border shadow-control-ui rounded-[var(--radius-panel)] p-4'} min-w-0 overflow-hidden`}>
            {/* Header */}
            <div
                className="flex flex-wrap items-start justify-between gap-3 mb-3"
            >
                <div className="flex min-w-0 flex-1 basis-48 items-center gap-2">
                    <div className={`shrink-0 ${compact ? 'p-1.5' : 'p-2'} bg-surface-subtle rounded-[var(--radius-control)]`}>
                        <Sparkles className={`${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} text-muted-foreground`} />
                    </div>
                    <div className="min-w-0">
                        <Typography as="h2" variant="sectionTitle" data-slot={compact ? 'dashboard-widget-title' : 'typography'} className="break-words">
                            Recomendações comerciais
                        </Typography>
                        {!compact && (
                            <p className="ds-type-metadata text-muted-foreground">
                                Regras de data prevista vencida ou etapa parada há 14 dias
                            </p>
                        )}
                    </div>
                    {suggestions.length > 0 && (
                        <span className="ds-type-badge shrink-0 px-2.5 py-0.5 bg-primary text-primary-foreground rounded-full">
                            {suggestions.length}
                        </span>
                    )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Button type="button" variant="secondary" size="sm"
                        onClick={(e) => {
                            e.stopPropagation();
                            handleGenerate();
                        }}
                        disabled={generating||!canManage}
                        className="disabled:cursor-progress"
                        title="Gerar novas sugestões"
                    >
                        {generating ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                            <RefreshCw className="h-3 w-3" />
                        )}
                        {generating ? 'Analisando...' : 'Gerar'}
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm"
                        aria-label={collapsed ? 'Expandir recomendações comerciais' : 'Recolher recomendações comerciais'}
                        aria-expanded={!collapsed}
                        onClick={() => setCollapsed(!collapsed)}
                        className="text-muted-foreground"
                    >
                        {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                    </Button>
                </div>
            </div>

            {/* Suggestions List */}
            {!collapsed && (
                <div className="min-w-0 flex-1">
                    {lookupError?<p role="alert" className="text-body-ui text-destructive-readable">Consulta indisponível. Tente gerar ou atualizar as recomendações.</p>:displaySuggestions.length === 0 ? (
                        <div className={compact ? "ds-dashboard-empty flex items-start gap-3" : "text-center py-8"}>
                            <div className={compact ? "shrink-0" : "inline-flex items-center justify-center w-14 h-14 rounded-full bg-muted/50 mb-3"}>
                                <Zap className={compact ? "h-5 w-5 text-muted-foreground" : "h-7 w-7 text-muted-foreground"} aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                                <Typography variant="record" className="mb-1">Nenhuma sugestão ativa</Typography>
                                <p className="text-metadata-ui text-muted-foreground">
                                    Clique em “Gerar” para avaliar os dados comerciais atuais. Nenhum modelo externo é utilizado.
                                </p>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {displaySuggestions.map((suggestion) => {
                                const TypeIcon = getTypeIcon(suggestion.type);
                                const isProcessing = processingIds.has(suggestion.id);

                                return (
                                    <div
                                        key={suggestion.id}
                                        data-recommendation-id={suggestion.id}
                                        className={`group bg-card border border-border rounded-[var(--radius-panel)] ${compact ? 'p-2.5' : 'p-3'} hover:border-primary/30 hover:shadow-card-ui hover:shadow-primary/5 transition-all ${isProcessing ? 'cursor-progress' : ''}`}
                                    >
                                        <div className="flex items-start gap-3">
                                            {/* Type Icon */}
                                            <div className={`p-2 rounded-[var(--radius-panel)] border ${getTypeColor(suggestion.type)} shrink-0`}>
                                                <TypeIcon className="h-4 w-4" />
                                            </div>

                                            {/* Content */}
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex-1">
                                                        <h3 className="ds-type-record text-foreground break-words">
                                                            {suggestion.title}
                                                        </h3>
                                                        {suggestion.dealTitle && (
                                                            <p className="ds-type-metadata text-primary mt-0.5 flex flex-wrap items-center gap-1">
                                                                <ArrowRight className="h-2.5 w-2.5" />
                                                                {suggestion.dealTitle}
                                                                {suggestion.companyName && (
                                                                    <span className="text-muted-foreground">• {suggestion.companyName}</span>
                                                                )}
                                                            </p>
                                                        )}
                                                    </div>

                                                    {/* Actions */}
                                                    <div className="flex items-center gap-1 shrink-0">
                                                        <button
                                                            disabled={isProcessing||!canManage} onClick={() => handleAccept(suggestion.id)}
                                                            className="p-1.5 rounded-[var(--radius-control)] bg-success-subtle text-foreground hover:bg-muted transition-colors"
                                                            title="Aceitar e criar atividade" aria-label="Aceitar e criar atividade"
                                                        >
                                                            {isProcessing ? (
                                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                            ) : (
                                                                <Check className="h-3.5 w-3.5" />
                                                            )}
                                                        </button>
                                                        <button
                                                            disabled={isProcessing||!canManage} onClick={() => handleDismiss(suggestion.id)}
                                                            className="p-1.5 rounded-[var(--radius-control)] bg-surface-subtle text-foreground hover:bg-muted transition-colors"
                                                            title="Dispensar" aria-label="Dispensar sugestão"
                                                        >
                                                            <X className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                </div>

                                                {/* Badges */}
                                                <div className={`flex flex-wrap items-center gap-1.5 ${compact ? 'mt-1.5' : 'mt-2'}`}>
                                                    <span className={`px-2 py-0.5 rounded-[var(--radius-control)] border text-metadata-ui font-semibold ds-case-default tracking-normal ${getTypeColor(suggestion.type)}`}>
                                                        {getTypeLabel(suggestion.type)}
                                                    </span>
                                                    <span className={`px-2 py-0.5 rounded-[var(--radius-control)] border text-metadata-ui font-semibold ds-case-default tracking-normal ${getPriorityColor(suggestion.priority)}`}>
                                                        {getPriorityLabel(suggestion.priority)}
                                                    </span>
                                                    {suggestion.suggestedDueDate && (
                                                        <span className="px-2 py-0.5 rounded-[var(--radius-control)] border border-border bg-surface-subtle text-metadata-ui font-bold text-foreground">
                                                            📅 {new Date(suggestion.suggestedDueDate + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
                                                        </span>
                                                    )}
                                                </div>

                                                {/* Reasoning (expandable on hover) */}
                                                {suggestion.reasoning && !compact && (
                                                    <p className="mt-2 text-metadata-ui text-muted-foreground leading-relaxed line-clamp-2 group-hover:line-clamp-none transition-all">
                                                        💡 {suggestion.reasoning}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
            {footer && <div className="pt-2 shrink-0">{footer}</div>}
        </div>
    );
}
