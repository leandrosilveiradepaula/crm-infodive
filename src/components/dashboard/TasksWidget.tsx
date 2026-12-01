'use client';
import { Button } from '@/components/ui/button';
import { DashboardWidgetTitle } from './DashboardWidgetParts';
import { useRouter } from 'next/navigation';
import { Calendar, CheckCircle2, Circle, AlertCircle, ArrowUpRight } from 'lucide-react';
import { useActivities } from '../../hooks/useActivities';
import type { Activity } from '../../types/activity';

export const TasksWidget = () => {
    const router = useRouter();
    const { activities } = useActivities();

    // Filter relevant tasks: Overdue or Due Today
    const relevantTasks = activities
        .filter(a => {
            if (a.status === 'completed') return false;
            const today = new Date().toISOString().split('T')[0];
            return a.dueDate && a.dueDate <= today;
        })
        .sort((a, b) => (a.dueDate || '')?.localeCompare(b.dueDate || ''));

    const overdueCount = relevantTasks.filter(a => {
        const today = new Date().toISOString().split('T')[0];
        return a.dueDate && a.dueDate < today;
    }).length;

    const formatDate = (dateStr?: string) => {
        if (!dateStr) return '';
        const today = new Date().toISOString().split('T')[0];
        if (dateStr === today) return 'Hoje';

        const date = new Date(dateStr);
        return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
    };

    return (
        <div className="ds-dashboard-widget">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                    <DashboardWidgetTitle>Minhas Tarefas</DashboardWidgetTitle>
                    {overdueCount > 0 && (
                        <span className="bg-destructive-subtle text-foreground ds-type-badge px-1.5 py-0.5 rounded border border-destructive/20">
                            {overdueCount} atrasadas
                        </span>
                    )}
                </div>
                <Button type="button" variant="link" size="sm" onClick={() => router.push('/activities')}>
                    Ver Todas
                </Button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto max-h-[300px] pr-2 custom-scrollbar">
                {relevantTasks.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center py-6">
                        <div className="w-10 h-10 rounded-full bg-success-subtle flex items-center justify-center mb-2.5">
                            <CheckCircle2 className="h-5 w-5 text-success" />
                        </div>
                        <p className="text-muted-foreground ds-type-metadata">Tudo em dia!</p>
                    </div>
                ) : (
                    relevantTasks.slice(0, 5).map((task) => {
                        const isOverdue = task.dueDate && task.dueDate < new Date().toISOString().split('T')[0];

                        return (
                            <button
                                type="button"
                                key={task.id}
                                className={`focus-ring w-full min-w-0 text-left group p-2.5 rounded-[var(--radius-panel)] transition-colors border border-transparent hover:bg-muted/50 ${isOverdue ? 'border-l-2 border-l-destructive bg-destructive-subtle' : ''}`}
                                onClick={() => router.push('/activities')}
                            >
                                <div className="flex items-start gap-2.5">
                                    <div className={`mt-0.5 ${isOverdue ? 'text-destructive' : 'text-muted-foreground group-hover:text-primary'}`}>
                                        {isOverdue ? <AlertCircle className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className={`ds-type-record truncate mb-1.5 ${isOverdue ? 'text-destructive-readable' : 'text-foreground hover:text-primary'}`}>
                                            {task.title}
                                        </p>
                                        <div className="flex items-center gap-2 mt-1">
                                            <span className={`ds-type-badge px-1.5 py-0.5 rounded ${task.priority === 'urgent' ? 'bg-destructive-subtle text-foreground' :
                                                task.priority === 'high' ? 'bg-warning-subtle text-foreground' :
                                                    'bg-surface-subtle text-muted-foreground'
                                                }`}>
                                                {task.priority === 'urgent' ? 'Urgente' : task.priority === 'high' ? 'Alta' : task.priority === 'medium' ? 'Média' : task.priority === 'low' ? 'Baixa' : task.priority}
                                            </span>
                                            {task.dueDate && (
                                                <span className={`ds-type-metadata flex items-center gap-1 ${isOverdue ? 'text-destructive-readable' : 'text-muted-foreground'}`}>
                                                    <Calendar className="h-3 w-3" />
                                                    {formatDate(task.dueDate)}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </button>
                        );
                    })
                )}
            </div>

            <Button type="button" variant="outline" className="w-full mt-4 shrink-0" onClick={() => router.push('/activities')}>
                <ArrowUpRight className="h-3 w-3 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                Gerenciar Atividades
            </Button>
        </div>
    );
};
