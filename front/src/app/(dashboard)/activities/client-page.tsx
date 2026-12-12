'use client';

import { RowActionsMenu } from '@/components/ui/row-actions-menu';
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
    Trash2,
} from 'lucide-react';
import type { Activity, ActivityStatus, ActivityType, CreateActivityInput, UpdateActivityInput } from '@crm/back/contracts/activity';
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
import { ActivityRemindersPanel } from '@/components/activities/ActivityRemindersPanel';
import { PersonalAlertsPanel } from '@/components/activities/PersonalAlertsPanel';
import { PageHeader } from '@/components/layout/PageHeader';
import { FilterBar, FilterSearch, FilterControls, FilterSelect } from '@/components/layout/FilterBar';
import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import { ViewToggleGroup, ViewToggleButton } from '@/components/ui/ViewToggle';
import { StatsGrid, type StatItem } from '@/components/layout/StatsGrid';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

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
            setError('Não foi possível carregar as atividades.');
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
                setError('Não foi possível carregar as atividades.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const handleAddActivity = async (data: CreateActivityInput) => {
        await createActivity(data);
        await fetchData();
    };

    const handleUpdateActivity = async (id: string, data: UpdateActivityInput) => {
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

        try {
            await handleUpdateActivity(id, { status: activity.status === 'completed' ? 'pending' : 'completed' });
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Não foi possível atualizar a atividade.');
        }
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

    const handleSaveActivity = async (data: CreateActivityInput) => {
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
            try {
                await handleDeleteActivity(id);
            } catch (error) {
                toast.error(error instanceof Error ? error.message : 'Não foi possível excluir a atividade.');
            }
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
        <WorkspaceFrame>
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

            <ActivityRemindersPanel onAccepted={fetchData} />
            <PersonalAlertsPanel />

            <StatsGrid items={statItems} />

            <FilterBar>
                <FilterSearch
                        aria-label="Buscar atividades"
                        placeholder="Buscar atividade por título ou descrição..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />

                <FilterControls>
                    <FilterSelect
                        aria-label="Filtrar atividades por status"
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value as ActivityStatus | 'all')}
                    >
                        <option value="all">Todos Status</option>
                        <option value="pending">Pendente</option>
                        <option value="in_progress">Em Progresso</option>
                        <option value="completed">Concluída</option>
                        <option value="cancelled">Cancelada</option>
                    </FilterSelect>

                    <FilterSelect
                        aria-label="Filtrar atividades por tipo"
                        value={filterType}
                        onChange={(e) => setFilterType(e.target.value as ActivityType | 'all')}
                    >
                        <option value="all">Todos Tipos</option>
                        <option value="task">Tarefa</option>
                        <option value="meeting">Reunião</option>
                        <option value="call">Ligação</option>
                        <option value="email">Email</option>
                        <option value="note">Nota</option>
                    </FilterSelect>

                    {/* View Toggle */}
                    <ViewToggleGroup>
                        <ViewToggleButton onClick={() => setViewMode('list')} aria-label="Visualização em lista" title="Visualização em lista" aria-pressed={viewMode === 'list'}>
                            <List className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden sm:inline ds-type-control">Lista</span>
                        </ViewToggleButton>
                        <ViewToggleButton onClick={() => setViewMode('calendar')} aria-label="Visualização em calendário" title="Visualização em calendário" aria-pressed={viewMode === 'calendar'}>
                            <CalendarIcon className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden sm:inline ds-type-control">Calendário</span>
                        </ViewToggleButton>
                    </ViewToggleGroup>
                </FilterControls>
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
                                                className={`glass-card p-5 rounded-[var(--radius-panel)] bg-card border border-border hover:border-primary/50 hover:shadow-card-ui hover:shadow-primary/10 group transition-all duration-300 relative overflow-hidden ${activity.status === 'completed' ? 'opacity-40 hover:opacity-60' : ''} ${isOverdue ? 'border-l-4 border-l-destructive' : ''}`}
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

                                                            {/* Actions */}
                                                            <RowActionsMenu label={`Ações da atividade ${activity.title}`} actions={[
                                                                {label:'Editar atividade', icon:Edit, onAction:()=>{setEditingActivity(activity);setShowNewModal(true);}},
                                                                {label:'Excluir atividade', icon:Trash2, destructive:true, onAction:()=>void handleDelete(activity.id)}
                                                            ]} />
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
        </WorkspaceFrame>
    );
}
