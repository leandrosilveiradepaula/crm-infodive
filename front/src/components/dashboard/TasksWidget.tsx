'use client';
import { Button } from '@/components/ui/button';
import { DashboardWidgetHeader } from './DashboardWidgetParts';
import { WorkspacePanel } from '@/components/layout/WorkspaceComposition';
import { useRouter } from 'next/navigation';
import { Calendar, CheckCircle2, Circle, AlertCircle } from 'lucide-react';
import { useActivities } from '../../hooks/useActivities';

export const TasksWidget = () => {
    const router = useRouter();
    const { activities, loading, error } = useActivities();

    // Filter relevant tasks: Overdue or Due Today
    const relevantTasks = activities
        .filter(a => {
            if (a.status === 'completed' || a.status === 'cancelled') return false;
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
        <WorkspacePanel className="ds-dashboard-widget">
            <DashboardWidgetHeader title="Minhas tarefas"
                description="Vencidas ou previstas para hoje"
                action={<Button type="button" variant="link" size="sm" onClick={() => router.push('/activities')}>Ver atividades</Button>} />
            {relevantTasks.length > 0 && <div className="flex flex-wrap items-center gap-2 mb-2 ds-type-metadata">
                {overdueCount > 0 && <span className="inline-flex items-center gap-1 bg-destructive-subtle text-destructive-readable ds-type-badge px-2 py-1 rounded-[var(--radius-control)]">
                    <AlertCircle className="size-3 shrink-0" aria-hidden="true" /> {overdueCount} atrasadas
                </span>}
                <span className="text-muted-foreground">{relevantTasks.length - overdueCount} para hoje</span>
            </div>}
            <div data-slot="dashboard-task-list" className="divide-y divide-border min-w-0">
                {error ? <p role="alert" className="text-destructive-readable">Não foi possível carregar as tarefas.</p>
                    : loading && relevantTasks.length === 0 ? <p role="status">Carregando tarefas…</p>
                    : relevantTasks.length === 0 ? (
                    <div className="ds-dashboard-empty flex items-center gap-2 text-left">
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-success-readable" aria-hidden="true" />
                        <p className="text-muted-foreground ds-type-body">Tudo em dia! Nenhuma tarefa vencida ou prevista para hoje.</p>
                    </div>
                ) : (
                    relevantTasks.slice(0, 4).map((task) => {
                        const isOverdue = task.dueDate && task.dueDate < new Date().toISOString().split('T')[0];

                        return (
                            <button
                                type="button"
                                key={task.id}
                                data-slot="dashboard-task-row"
                                className="focus-ring w-full min-w-0 text-left group px-2 py-3 transition-colors hover:bg-surface-subtle"
                                onClick={() => router.push('/activities')}
                            >
                                <div className="flex items-start gap-2.5">
                                    <div className={`mt-0.5 ${isOverdue ? 'text-destructive-readable' : 'text-muted-foreground group-hover:text-primary'}`}>
                                        {isOverdue ? <AlertCircle className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="ds-type-record text-foreground [overflow-wrap:anywhere]">
                                            {task.title}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-2 mt-1">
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
            {relevantTasks.length > 4 && <p className="border-t border-border pt-3 mt-2 ds-type-metadata text-muted-foreground">Exibindo 4 de {relevantTasks.length} tarefas. Consulte todas em Atividades.</p>}
        </WorkspacePanel>
    );
};
