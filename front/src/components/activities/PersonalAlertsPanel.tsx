'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Typography } from '@/components/ui/typography';
import { useAuth } from '@/hooks/useAuth';
import {
    createActivity, createActivityMonitoring, deleteActivityMonitoring, updateActivityMonitoring, getActivities, getActivityLinks, getActivityMonitoring, updateActivity,
} from '@/api-clients/activities';
import type { Activity, ActivityLinks } from '@crm/back/contracts/activity';
import type { ActivityMonitoringWorkspace } from '@crm/back/contracts/activity-monitoring';

const errorMessage = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

function SellerReminders() {
    const [reminders, setReminders] = useState<Activity[]>([]);
    const [links, setLinks] = useState<ActivityLinks>({ leads: [], opportunities: [], accounts: [] });
    const [title, setTitle] = useState('');
    const [dueDate, setDueDate] = useState('');
    const [target, setTarget] = useState('');

    const [version, setVersion] = useState(0);
    const load = useCallback(async () => setVersion((value) => value + 1), []);
    useEffect(() => {
        let active = true;
        Promise.all([getActivities(), getActivityLinks()]).then(([activities, options]) => {
            if (!active) return;
            setReminders(activities.filter((item) => item.source === 'personal_reminder' && item.status !== 'completed'));
            setLinks(options);
        }).catch((err: unknown) => toast.error(errorMessage(err, 'Não foi possível carregar os lembretes.')));
        return () => { active = false; };
    }, [version]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const [kind, id] = target.split(':');
        try {
            await createActivity({
                title, type: 'task', dueDate, personalReminder: true,
                ...(kind === 'deal' ? { dealId: id } : { accountId: id }),
            });
            setTitle(''); setDueDate(''); setTarget('');
            toast.success('Lembrete criado.');
            await load();
        } catch (err: unknown) {
            toast.error(errorMessage(err, 'Não foi possível criar o lembrete.'));
        }
    };

    const complete = async (id: string) => {
        try {
            await updateActivity(id, { status: 'completed' });
            await load();
        } catch (err: unknown) {
            toast.error(errorMessage(err, 'Não foi possível concluir o lembrete.'));
        }
    };

    return (
        <section aria-label="Meus lembretes" className="space-y-3">
            <Typography variant="sectionTitle">Meus lembretes</Typography>
            <form onSubmit={submit} className="flex flex-wrap gap-2">
                <Input aria-label="Lembrete" required value={title} onChange={(e) => setTitle(e.target.value)} className="max-w-xs" />
                <Input aria-label="Data do lembrete" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="max-w-40" />
                <NativeSelect aria-label="Conta ou Oportunidade" className="ds-type-control h-[var(--ds-control-height-default)] rounded-[var(--radius-control)] border border-input bg-surface-raised px-[var(--ds-control-padding-field)]" required value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">Vincular a…</option>
                    {(links.accounts ?? []).map((a) => <option key={a.id} value={`account:${a.id}`}>Conta: {a.title}</option>)}
                    {links.opportunities.map((o) => <option key={o.id} value={`deal:${o.id}`}>Oportunidade: {o.title}</option>)}
                </NativeSelect>
                <Button type="submit">Criar lembrete</Button>
            </form>
            <ul className="space-y-1">
                {reminders.map((item) => (
                    <li key={item.id} className="flex items-center gap-2">
                        <span>{item.title} · {item.dueDate} · {item.accountName ?? item.dealTitle}</span>
                        <Button size="sm" variant="outline" onClick={() => void complete(item.id)}>Concluir</Button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function AdminMonitoring() {
    const [data, setData] = useState<ActivityMonitoringWorkspace | null>(null);
    const [sellerId, setSellerId] = useState('');
    const [days, setDays] = useState('7');

    const [version, setVersion] = useState(0);
    const load = useCallback(async () => setVersion((value) => value + 1), []);
    useEffect(() => {
        let active = true;
        getActivityMonitoring().then((result) => { if (active) setData(result); })
            .catch((err: unknown) => toast.error(errorMessage(err, 'Não foi possível carregar o monitoramento.')));
        return () => { active = false; };
    }, [version]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        try {
            await createActivityMonitoring({ sellerId, inactivityDays: Number(days) });
            toast.success('Monitoramento criado.');
            await load();
        } catch (err: unknown) {
            toast.error(errorMessage(err, 'Não foi possível criar o monitoramento.'));
        }
    };

    const change = async (action: () => Promise<void>, fallback: string) => {
        try { await action(); await load(); }
        catch (err: unknown) { toast.error(errorMessage(err, fallback)); }
    };

    return (
        <section aria-label="Monitoramento de Vendedores" className="space-y-3">
            <Typography variant="sectionTitle">Monitoramento de Vendedores</Typography>
            <form onSubmit={submit} className="flex flex-wrap gap-2">
                <NativeSelect aria-label="Vendedor" className="ds-type-control h-[var(--ds-control-height-default)] rounded-[var(--radius-control)] border border-input bg-surface-raised px-[var(--ds-control-padding-field)]" required value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
                    <option value="">Vendedor…</option>
                    {(data?.sellers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </NativeSelect>
                <Input aria-label="Dias sem movimento" type="number" min={1} max={365} required value={days}
                    onChange={(e) => setDays(e.target.value)} className="max-w-28" />
                <Button type="submit">Monitorar</Button>
            </form>
            <ul className="space-y-1" aria-label="Regras de monitoramento">
                {(data?.rules ?? []).map((rule) => (
                    <li key={rule.id} className="flex items-center gap-2">
                        <span>{rule.sellerName}</span>
                        <Input aria-label={`Dias sem movimento de ${rule.sellerName}`} type="number" min={1} max={365}
                            defaultValue={rule.inactivityDays} className="max-w-28"
                            onBlur={(e) => {
                                const value = Number(e.target.value);
                                if (value !== rule.inactivityDays) void change(() => updateActivityMonitoring(rule.id, value), 'Não foi possível alterar os dias.');
                            }} />
                        <Button size="sm" variant="outline"
                            onClick={() => void change(() => deleteActivityMonitoring(rule.id), 'Não foi possível remover o monitoramento.')}>
                            Remover
                        </Button>
                    </li>
                ))}
            </ul>
            <ul className="space-y-1">
                {(data?.alerts ?? []).map((a) => (
                    <li key={`${a.ruleId}-${a.dealId}`}>{a.sellerName}: {a.dealTitle} está há {a.days} dias sem movimento.</li>
                ))}
            </ul>
        </section>
    );
}

export function PersonalAlertsPanel() {
    const { profile } = useAuth();
    if (profile?.role === 'admin') return <AdminMonitoring />;
    if (profile?.role === 'vendedor') return <SellerReminders />;
    return null;
}
