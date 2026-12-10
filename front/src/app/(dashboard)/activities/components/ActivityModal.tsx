import { useEffect, useState, type FormEvent } from 'react';
import type { Activity, ActivityLinks, CreateActivityInput } from '@crm/back/contracts/activity';
import { getActivityLinks } from '@/api-clients/activities';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ThemeInput, ThemeLabel, ThemeSelect } from '@/components/ui/theme/ThemeComponents';

interface ActivityModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (activity: CreateActivityInput) => Promise<void>;
    onDelete?: (id: string) => Promise<void>;
    activity?: Activity | null;
}

function initialFields(activity?: Activity | null): CreateActivityInput {
    return {
        title: activity?.title ?? '', description: activity?.description ?? '',
        type: activity?.type ?? 'task', priority: activity?.priority ?? 'medium',
        leadId: activity?.leadId ?? null, dealId: activity?.dealId ?? null,
        dueDate: activity ? activity.dueDate ?? null : new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }),
        dueTime: activity ? activity.dueTime ?? null : '09:00',
        location: activity?.location ?? '',
    };
}

function ActivityForm({ activity, onClose, onSave, onDelete }: Omit<ActivityModalProps, 'isOpen'>) {
    const [fields, setFields] = useState(() => initialFields(activity));
    const [links, setLinks] = useState<ActivityLinks>({ leads: [], opportunities: [] });
    const [linksUnavailable, setLinksUnavailable] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        getActivityLinks().then((result) => {
            if (active) setLinks(result);
        }).catch(() => {
            if (active) setLinksUnavailable(true);
        });
        return () => { active = false; };
    }, []);

    async function submit(event: FormEvent) {
        event.preventDefault();
        await run(() => onSave(fields));
    }

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setError(null);
        try {
            await action();
            onClose();
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Não foi possível concluir a operação.');
        } finally {
            setBusy(false);
        }
    }

    const link = fields.leadId ? `lead:${fields.leadId}` : fields.dealId ? `deal:${fields.dealId}` : '';
    const showCurrentLink = Boolean(link && !links.leads.some(({ id }) => id === fields.leadId)
        && !links.opportunities.some(({ id }) => id === fields.dealId));

    return (
        <form onSubmit={submit} className="space-y-4">
            <div>
                <ThemeLabel htmlFor="activity-title">Título</ThemeLabel>
                <ThemeInput id="activity-title" required maxLength={200} value={fields.title}
                    onChange={(event) => setFields({ ...fields, title: event.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <ThemeLabel htmlFor="activity-type">Tipo</ThemeLabel>
                    <ThemeSelect id="activity-type" value={fields.type}
                        onChange={(event) => setFields({ ...fields, type: event.target.value as Activity['type'] })}>
                        <option value="task">Tarefa</option>
                        <option value="meeting">Reunião</option>
                        <option value="call">Ligação</option>
                        <option value="email">E-mail</option>
                        <option value="note">Nota</option>
                    </ThemeSelect>
                </div>
                <div>
                    <ThemeLabel htmlFor="activity-priority">Prioridade</ThemeLabel>
                    <ThemeSelect id="activity-priority" value={fields.priority}
                        onChange={(event) => setFields({ ...fields, priority: event.target.value as Activity['priority'] })}>
                        <option value="low">Baixa</option>
                        <option value="medium">Média</option>
                        <option value="high">Alta</option>
                        <option value="urgent">Urgente</option>
                    </ThemeSelect>
                </div>
                <div>
                    <ThemeLabel htmlFor="activity-date">Data</ThemeLabel>
                    <ThemeInput id="activity-date" type="date" value={fields.dueDate ?? ''}
                        onChange={(event) => setFields({ ...fields, dueDate: event.target.value || null })} />
                </div>
                <div>
                    <ThemeLabel htmlFor="activity-time">Horário</ThemeLabel>
                    <ThemeInput id="activity-time" type="time" value={fields.dueTime ?? ''}
                        onChange={(event) => setFields({ ...fields, dueTime: event.target.value || null })} />
                </div>
            </div>
            <div>
                <ThemeLabel htmlFor="activity-link">Vínculo</ThemeLabel>
                <ThemeSelect id="activity-link" value={link} onChange={(event) => {
                    const [kind, id] = event.target.value.split(':');
                    setFields({ ...fields, leadId: kind === 'lead' ? id : null, dealId: kind === 'deal' ? id : null });
                }}>
                    <option value="">Sem vínculo</option>
                    {showCurrentLink && <option value={link}>Vínculo atual</option>}
                    <optgroup label="Leads">
                        {links.leads.map(({ id, title }) => <option key={id} value={`lead:${id}`}>{title}</option>)}
                    </optgroup>
                    <optgroup label="Oportunidades">
                        {links.opportunities.map(({ id, title }) => <option key={id} value={`deal:${id}`}>{title}</option>)}
                    </optgroup>
                </ThemeSelect>
                {linksUnavailable && <p role="alert" className="ds-type-metadata text-destructive-readable">Não foi possível carregar os vínculos.</p>}
            </div>
            <div>
                <ThemeLabel htmlFor="activity-description">Descrição</ThemeLabel>
                <textarea id="activity-description" rows={3} maxLength={5000} value={fields.description}
                    className="w-full rounded-[var(--radius-control)] border border-border bg-background p-3 ds-type-control"
                    onChange={(event) => setFields({ ...fields, description: event.target.value })} />
            </div>
            {fields.type === 'meeting' && (
                <div>
                    <ThemeLabel htmlFor="activity-location">Local da reunião</ThemeLabel>
                    <ThemeInput id="activity-location" maxLength={1000} value={fields.location}
                        onChange={(event) => setFields({ ...fields, location: event.target.value })} />
                </div>
            )}
            {error && <p role="alert" className="text-destructive-readable">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
                {activity && onDelete && (
                    <Button type="button" variant="destructive" disabled={busy}
                        onClick={() => {
                            if (window.confirm('Deseja excluir esta atividade?')) void run(() => onDelete(activity.id));
                        }}>Excluir</Button>
                )}
                <Button type="submit" disabled={busy}>{activity ? 'Salvar' : 'Criar atividade'}</Button>
            </div>
        </form>
    );
}

export function ActivityModal({ isOpen, ...props }: ActivityModalProps) {
    return (
        <Dialog open={isOpen} onOpenChange={(open) => { if (!open) props.onClose(); }}>
            <DialogContent showCloseButton={false} className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
                <DialogTitle>{props.activity ? 'Editar atividade' : 'Nova atividade'}</DialogTitle>
                <DialogDescription>Preencha os detalhes da atividade.</DialogDescription>
                {isOpen && <ActivityForm key={props.activity?.id ?? 'new'} {...props} />}
            </DialogContent>
        </Dialog>
    );
}
