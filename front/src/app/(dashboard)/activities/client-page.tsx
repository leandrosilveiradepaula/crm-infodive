'use client';

import { useState, useMemo, useEffect } from 'react';
import {
    Activity as ActivityIcon,
    AlertCircle,
    AlertTriangle,
    Calendar as CalendarIcon,
    CalendarCheck,
    CheckCircle2,
    Circle,
    Clock3,
    Edit,
    List,
    Loader2,
    Plus,
    Search,
    Trash2,
} from 'lucide-react';
import type { Activity, ActivityStatus, ActivityType } from '@/types/activity';
import { getActivities, createActivity, updateActivity, deleteActivity } from '@/api-clients/activities';
import { CalendarView } from './components/CalendarView';
import { ActivityModal } from './components/ActivityModal';
import { ActivityMetadataBadges } from './components/ActivityMetadataBadges';
import {
    ACTIVITY_GROUP_META,
    ACTIVITY_GROUP_ORDER,
    computeActivityStats,
    filterActivitiesList,
    groupActivitiesByDate,
} from './components/activity-helpers';
import { AiSuggestionsPanel } from '@/components/activities/AiSuggestionsPanel';
import { ThemeInput, ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { PageHeader } from '@/components/layout/PageHeader';
import { FilterBar } from '@/components/layout/FilterBar';
import { StatsGrid, type StatItem } from '@/components/layout/StatsGrid';
import { Button } from '@/components/ui/button';

type ViewMode = 'list' | 'calendar';

export function ActivitiesClientPage() {
    const [activities, setActivities] = useState<Activity[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [viewMode, setViewMode] = useState<ViewMode>('list');
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState<ActivityStatus | 'all'>('all');
    const [filterType, setFilterType] = useState<ActivityType | 'all'>('all');
    const [showNewModal, setShowNewModal] = useState(false);
    const [editingActivity, setEditingActivity] = useState<Activity | null>(null);

    const fetchData = async () => {
        setLoading(true);
        try {
            const data = await getActivities();
            setActivities(data);
            setError(null);
        } catch {
            setError('Failed to load activities');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        let active = true;
        getActivities()
            .then((data) => {
                if (!active) return;
                setActivities(data);
                setError(null);
            })
            .catch(() => {
                if (!active) return;
                setError('Failed to load activities');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const handleAddActivity = async (data: Partial<Activity>) => {
        await createActivity(data);
        await fetchData();
    };

    const handleUpdateActivity = async (id: string, data: Partial<Activity>) => {
        await updateActivity(id, data);
        await fetchData();
    };

    const handleDeleteActivity = async (id: string) => {
        await deleteActivity(id);
        await fetchData();
    };

    const handleToggleComplete = async (id: string) => {
        const activity = activities.find((a) => a.id === id);
        if (!activity) return;

        await updateActivity(id, {
            status: activity.status === 'completed' ? 'pending' : 'completed',
            completedAt: activity.status === 'completed' ? undefined : new Date().toISOString(),
        });
        await fetchData();
    };

    const stats = useMemo(() => computeActivityStats(activities), [activities]);

    const filteredActivities = useMemo(
        () => filterActivitiesList(activities, searchTerm, filterStatus, filterType),
        [activities, searchTerm, filterStatus, filterType],
    );

    const groupedActivities = useMemo(
        () => groupActivitiesByDate(filteredActivities),
        [filteredActivities],
    );

    const handleSaveActivity = async (data: Partial<Activity>) => {
        if (editingActivity) {
            await handleUpdateActivity(editingActivity.id, data);
        } else {
            await handleAddActivity(data);
        }
        setShowNewModal(false);
        setEditingActivity(null);
    };

    const handleDelete = async (id: string) => {
        if (confirm('Tem certeza que deseja excluir esta atividade?')) {
            await handleDeleteActivity(id);
        }
    };

    const statItems: StatItem[] = [
        {
            label: 'Total Geral',
            value: stats.total,
            description: 'Atividades na base',
            icon: ActivityIcon,
            tone: 'primary',
        },
        {
            label: 'Pendentes',
            value: stats.pending,
            description: 'Aguardando execução',
            icon: Clock3,
            tone: 'warning',
        },
        {
            label: 'Atrasadas',
            value: stats.overdue,
            description: 'Atenção requerida',
            icon: AlertTriangle,
            tone: 'destructive',
        },
        {
            label: 'Hoje',
            value: stats.today,
            description: 'Programadas p/ agora',
            icon: CalendarCheck,
            tone: 'info',
        },
    ];

    if (loading && activities.length === 0) {
        return (
            <div className="flex items-center justify-center h-full min-h-[400px]">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    const nowStr = new Date().toISOString().split('T')[0];

    return (
        <div className="ds-workspace-stack">
            {error && (
                <div className="bg-destructive-subtle border border-destructive/20 p-4 rounded-[var(--radius-panel)] flex items-center gap-3 text-destructive-readable animate-slide-up">
                    <AlertCircle className="h-5 w-5" />
                    <span className="text-body-ui font-medium">Erro ao sincronizar dados: {error}</span>
                </div>
            )}

            <PageHeader
                title="Gestão de Atividades"
                description="Gerencie tarefas, reuniões e follow-ups"
            >
                <Button
                    onClick={() => {
                        setEditingActivity(null);
                        setShowNewModal(true);
                    }}
                    size="lg"
                >
                    <Plus />
                    Nova Atividade
                </Button>
            </PageHeader>

            <AiSuggestionsPanel onAccepted={fetchData} />

            <StatsGrid items={statItems} />

            <FilterBar>
                <div className="relative flex-1 w-full group">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                    <ThemeInput
                        aria-label="Buscar atividades"
                        placeholder="Buscar atividade por título ou descrição..."
                        className="h-10 w-full pl-11"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>

                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto">
                    <ThemeSelect
                        aria-label="Filtrar atividades por status"
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value as ActivityStatus | 'all')}
                        className="h-10 min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none"
                    >
                        <option value="all">Todos Status</option>
                        <option value="pending">Pendente</option>
                        <option value="in_progress">Em Progresso</option>
                        <option value="completed">Concluída</option>
                        <option value="cancelled">Cancelada</option>
                    </ThemeSelect>

                    <ThemeSelect
                        aria-label="Filtrar atividades por tipo"
                        value={filterType}
                        onChange={(e) => setFilterType(e.target.value as ActivityType | 'all')}
                        className="h-10 min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none"
                    >
                        <option value="all">Todos Tipos</option>
                        <option value="task">Tarefa</option>
                        <option value="meeting">Reunião</option>
                        <option value="call">Ligação</option>
                        <option value="email">Email</option>
                        <option value="note">Nota</option>
                    </ThemeSelect>

                    <div role="group" aria-label="Modo de visualização" className="flex h-10 items-center gap-1 rounded-[var(--radius-control)] border border-border bg-muted p-1">
                        <button
                            type="button"
                            onClick={() => setViewMode('list')}
                            aria-label="Visualização em lista"
                            aria-pressed={viewMode === 'list'}
                            className={`focus-ring rounded-[var(--radius-control)] p-2 transition-colors ${viewMode === 'list' ? 'bg-background text-foreground shadow-control-ui' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            <List className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('calendar')}
                            aria-label="Visualização em calendário"
                            aria-pressed={viewMode === 'calendar'}
                            className={`focus-ring rounded-[var(--radius-control)] p-2 transition-colors ${viewMode === 'calendar' ? 'bg-background text-foreground shadow-control-ui' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            <CalendarIcon className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            </FilterBar>

            {viewMode === 'list' && (
                <div className="space-y-8">
                    {ACTIVITY_GROUP_ORDER.map((group) => {
                        const items = groupedActivities[group];
                        if (items.length === 0) return null;
                        const meta = ACTIVITY_GROUP_META[group];

                        return (
                            <div key={group} className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                                <h3 className={`text-metadata-ui font-semibold ds-case-default tracking-normal mb-4 flex items-center gap-2 ${meta.colorClass}`}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-current"></span>
                                    {meta.title}
                                    <span className="ml-1 text-foreground">({items.length})</span>
                                </h3>
                                <div className="space-y-3">
                                    {items.map((activity) => {
                                        const isOverdue = activity.status === 'pending' && activity.dueDate && activity.dueDate < nowStr;

                                        return (
                                            <div
                                                key={activity.id}
                                                className={`glass-card p-5 rounded-[var(--radius-panel)] bg-card border border-border hover:border-primary/50 hover:shadow-card-ui hover:shadow-primary/10 cursor-pointer group transition-all duration-300 relative overflow-hidden ${activity.status === 'completed' ? 'opacity-40 hover:opacity-60' : ''} ${isOverdue ? 'border-l-4 border-l-destructive' : ''}`}
                                                onClick={() => {
                                                    setEditingActivity(activity);
                                                    setShowNewModal(true);
                                                }}
                                            >
                                                <div className="absolute top-0 right-0 w-24 h-24 bg-surface-subtle opacity-0 group-hover:opacity-100 transition-opacity rounded-full -mr-10 -mt-10" />

                                                <div className="flex items-start gap-5 relative z-10">
                                                    <button
                                                        type="button"
                                                        aria-label={activity.status === 'completed' ? 'Reabrir atividade' : 'Concluir atividade'}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleToggleComplete(activity.id);
                                                        }}
                                                        className="mt-1 flex-shrink-0"
                                                    >
                                                        {activity.status === 'completed' ? (
                                                            <CheckCircle2 className="h-6 w-6 text-success" />
                                                        ) : (
                                                            <Circle className="h-6 w-6 text-muted-foreground group-hover:text-primary transition-colors" />
                                                        )}
                                                    </button>

                                                    <div className="flex-1 min-w-0">
                                                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                                                            <div className="flex-1">
                                                                <h4 className={`text-section-title font-bold text-foreground mb-2 ${activity.status === 'completed' ? 'line-through text-muted-foreground' : ''}`}>
                                                                    {activity.title}
                                                                </h4>
                                                                {activity.description && (
                                                                    <p className="text-body-ui text-muted-foreground mb-3 line-clamp-2 font-medium">{activity.description}</p>
                                                                )}
                                                                <ActivityMetadataBadges activity={activity} />
                                                            </div>

                                                            <div className="flex gap-2">
                                                                <button
                                                                    type="button"
                                                                    aria-label="Editar atividade"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setEditingActivity(activity);
                                                                        setShowNewModal(true);
                                                                    }}
                                                                    className="p-2 bg-muted/50 hover:bg-primary/10 rounded-[var(--radius-panel)] text-muted-foreground hover:text-primary transition-colors border border-border"
                                                                >
                                                                    <Edit className="h-4 w-4" />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    aria-label="Excluir atividade"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleDelete(activity.id);
                                                                    }}
                                                                    className="p-2 bg-card/5 hover:bg-destructive-subtle rounded-[var(--radius-panel)] text-muted-foreground hover:text-destructive-readable transition-colors border border-border/50"
                                                                >
                                                                    <Trash2 className="h-4 w-4" />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}

                    {filteredActivities.length === 0 && (
                        <div className="text-center py-20 bg-card rounded-[var(--radius-panel)] border border-border border-dashed">
                            <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-muted mb-6 border border-border animate-pulse">
                                <List className="h-10 w-10 text-muted-foreground" />
                            </div>
                            <h3 className="text-section-title font-semibold text-foreground mb-2 tracking-normal">Nenhuma atividade encontrada</h3>
                            <p className="text-muted-foreground font-medium">Tente ajustar os filtros ou criar uma nova atividade para começar.</p>
                        </div>
                    )}
                </div>
            )}

            {viewMode === 'calendar' && (
                <CalendarView
                    activities={filteredActivities}
                    onActivityClick={(activity) => {
                        setEditingActivity(activity);
                        setShowNewModal(true);
                    }}
                />
            )}

            <ActivityModal
                isOpen={showNewModal || !!editingActivity}
                onClose={() => {
                    setShowNewModal(false);
                    setEditingActivity(null);
                }}
                onSave={handleSaveActivity}
                onDelete={handleDeleteActivity}
                activity={editingActivity}
            />
        </div>
    );
}
