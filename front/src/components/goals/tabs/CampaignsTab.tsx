'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { Campaign, CampaignCreate, CampaignList } from '@crm/back/contracts/campaign';
import { createCampaign, deleteCampaign, listCampaigns, updateCampaign } from '@/api-clients/campaigns';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { NativeSelect } from '@/components/ui/native-select';
import { Progress } from '@/components/ui/progress';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { Textarea } from '@/components/ui/textarea';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';

type Currency = Campaign['currency'];
type ListedCampaign = CampaignList['campaigns'][number];

const formatCents = (cents: number, currency: Currency) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(cents / 100);
const formatDate = (date: string) => date.split('-').reverse().join('/');
const formatPercent = (bps: number) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(bps / 100)}%`;
const errorMessage = (error: unknown) =>
    error instanceof Error && error.message ? error.message : 'Não foi possível concluir. Tente novamente.';

const fieldsOf = ({ name, description, start_date, end_date, target_cents, currency, active }: Campaign): CampaignCreate =>
    ({ name, description, start_date, end_date, target_cents, currency, active });

export function CampaignsTab() {
    const { can } = usePermissions();
    if (!can('campaigns:read')) {
        return <p role="alert" className="ds-type-body text-destructive-readable">Sem permissão para visualizar Campanhas.</p>;
    }
    return <CampaignsWorkspace />;
}

function CampaignsWorkspace() {
    const { can } = usePermissions();
    const canCreate = can('campaigns:create');
    const canEdit = can('campaigns:edit');
    const canDelete = can('campaigns:delete');

    const [data, setData] = useState<CampaignList | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    /** `new` opens an empty form; a Campaign id opens that Campaign for editing. */
    const [editing, setEditing] = useState<string | null>(null);
    const latestRequest = useRef(0);

    const load = useCallback(() => {
        const request = ++latestRequest.current;
        return listCampaigns().then((result) => {
            if (request !== latestRequest.current) return;
            setLoadError(null);
            setData(result);
        }, (error: unknown) => {
            if (request !== latestRequest.current) return;
            setData(null);
            setLoadError(errorMessage(error));
        });
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    /** Returns whether the server accepted the write, so a form only closes on success. */
    const write = async (work: () => Promise<unknown>, success: string) => {
        let saved = false;
        try {
            await work();
            saved = true;
            toast.success(success);
        } catch (error) {
            toast.error(errorMessage(error));
        }
        await load();
        return saved;
    };

    const remove = (campaign: Campaign) => {
        if (!confirm(`Excluir a campanha ${campaign.name}?`)) return;
        void write(() => deleteCampaign(campaign.id, campaign.revision), 'Campanha excluída.');
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="ds-type-section-title text-foreground">Campanhas</h2>
                    <p className="ds-type-metadata text-muted-foreground mt-1">
                        {canCreate ? 'Crie Campanhas com período e objetivo e acompanhe o time.' : 'Campanhas ativas e a sua contribuição.'}
                    </p>
                </div>
                {canCreate && editing !== 'new' && (
                    <Button type="button" onClick={() => setEditing('new')}>
                        <Plus aria-hidden="true" /> Nova campanha
                    </Button>
                )}
            </div>

            <p className="rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3 ds-type-metadata text-muted-foreground">
                O realizado soma as Oportunidades ganhas dentro do período, na moeda da Campanha. O realizado por Pedidos
                (faturado e pago) está indisponível até os Pedidos serem portados. Campanhas não entram no cálculo da Comissão.
                {data?.scope === 'own' && ' Você vê a sua contribuição; o total do time é visível ao Admin.'}
            </p>

            {editing === 'new' && (
                <CampaignForm
                    title="Nova campanha"
                    onCancel={() => setEditing(null)}
                    onSubmit={async (fields) => {
                        if (await write(() => createCampaign(fields), 'Campanha criada.')) setEditing(null);
                    }}
                />
            )}

            {loadError ? (
                <div className="flex flex-col items-start gap-2">
                    <p role="alert" className="ds-type-body text-destructive-readable">{loadError}</p>
                    <Button type="button" variant="outline" onClick={() => {
                        setLoadError(null);
                        void load();
                    }}>Tentar novamente</Button>
                </div>
            ) : !data ? (
                <LoadingSpinner />
            ) : data.campaigns.length === 0 ? (
                <p className="ds-type-body text-muted-foreground">
                    {canCreate ? 'Nenhuma campanha cadastrada.' : 'Nenhuma campanha ativa.'}
                </p>
            ) : (
                <ul className="space-y-3">
                    {data.campaigns.map((campaign) => (
                        <li key={campaign.id}>
                            {editing === campaign.id ? (
                                <CampaignForm
                                    title={`Editar ${campaign.name}`}
                                    initial={fieldsOf(campaign)}
                                    onCancel={() => setEditing(null)}
                                    onSubmit={async (fields) => {
                                        const saved = await write(
                                            () => updateCampaign(campaign.id, { ...fields, revision: campaign.revision }),
                                            'Campanha salva.',
                                        );
                                        if (saved) setEditing(null);
                                    }}
                                />
                            ) : (
                                <CampaignCard
                                    campaign={campaign}
                                    scope={data.scope}
                                    actions={[
                                        canEdit && { label: 'Editar campanha', icon: Pencil, onAction: () => setEditing(campaign.id) },
                                        canEdit && {
                                            label: campaign.active ? 'Desativar campanha' : 'Ativar campanha',
                                            icon: campaign.active ? Pause : Play,
                                            onAction: () => void write(
                                                () => updateCampaign(campaign.id, {
                                                    ...fieldsOf(campaign), active: !campaign.active, revision: campaign.revision,
                                                }),
                                                campaign.active ? 'Campanha desativada.' : 'Campanha ativada.',
                                            ),
                                        },
                                        canDelete && {
                                            label: 'Excluir campanha', icon: Trash2, destructive: true,
                                            onAction: () => remove(campaign),
                                        },
                                    ]}
                                />
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function CampaignCard({ campaign, scope, actions }: {
    campaign: ListedCampaign;
    scope: CampaignList['scope'];
    actions: Parameters<typeof RowActionsMenu>[0]['actions'];
}) {
    const { progress, currency } = campaign;
    const achievedLabel = scope === 'team' ? 'Realizado do time' : 'Sua contribuição';
    return (
        <article aria-label={campaign.name} className="space-y-3 rounded-[var(--radius-panel)] border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="ds-type-record text-foreground">{campaign.name}</h3>
                    <p className="ds-type-metadata text-muted-foreground">
                        {formatDate(campaign.start_date)} a {formatDate(campaign.end_date)}
                        {!campaign.active && ' · Inativa'}
                    </p>
                    {campaign.description && <p className="mt-1 ds-type-body text-muted-foreground">{campaign.description}</p>}
                </div>
                <RowActionsMenu label={`Ações da campanha ${campaign.name}`} actions={actions} />
            </div>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                    <dt className="ds-type-metadata text-muted-foreground">Objetivo do time</dt>
                    <dd className="ds-type-record text-foreground tabular-nums">{formatCents(campaign.target_cents, currency)}</dd>
                </div>
                <div>
                    <dt className="ds-type-metadata text-muted-foreground">{achievedLabel}</dt>
                    <dd className="ds-type-record text-foreground tabular-nums">{formatCents(progress.achieved_cents, currency)}</dd>
                    <dd className="ds-type-metadata text-muted-foreground">
                        {progress.opportunity_count === 1 ? '1 Oportunidade ganha' : `${progress.opportunity_count} Oportunidades ganhas`}
                    </dd>
                </div>
                <div>
                    <dt className="ds-type-metadata text-muted-foreground">Do objetivo</dt>
                    <dd className="ds-type-record text-foreground tabular-nums">{formatPercent(progress.percent_bps)}</dd>
                </div>
            </dl>
            <Progress
                role="progressbar"
                aria-label={`${achievedLabel} em ${campaign.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, progress.percent_bps / 100)}
                value={Math.min(100, progress.percent_bps / 100)}
            />
        </article>
    );
}

function CampaignForm({ title, initial, onSubmit, onCancel }: {
    title: string;
    initial?: CampaignCreate;
    onSubmit: (fields: CampaignCreate) => Promise<void>;
    onCancel: () => void;
}) {
    const [name, setName] = useState(initial?.name ?? '');
    const [description, setDescription] = useState(initial?.description ?? '');
    const [startDate, setStartDate] = useState(initial?.start_date ?? '');
    const [endDate, setEndDate] = useState(initial?.end_date ?? '');
    const [currency, setCurrency] = useState<Currency>(initial?.currency ?? 'BRL');
    const [target, setTarget] = useState(initial ? initial.target_cents / 100 : 0);
    const [saving, setSaving] = useState(false);

    const periodInvalid = Boolean(startDate && endDate && endDate < startDate);
    const complete = Boolean(name.trim() && startDate && endDate && target > 0) && !periodInvalid;

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!complete) return;
        setSaving(true);
        await onSubmit({
            name: name.trim(), description: description.trim(), start_date: startDate, end_date: endDate,
            currency, target_cents: Math.round(target * 100), active: initial?.active ?? true,
        });
        setSaving(false);
    };

    return (
        <form aria-label={title} onSubmit={(event) => void submit(event)}
            className="space-y-3 rounded-[var(--radius-panel)] border border-border bg-card p-4">
            <h3 className="ds-type-record text-foreground">{title}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1 ds-type-metadata-emphasis text-muted-foreground sm:col-span-2 lg:col-span-4">
                    Nome
                    <Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="space-y-1 ds-type-metadata-emphasis text-muted-foreground">
                    Início
                    <Input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
                </label>
                <label className="space-y-1 ds-type-metadata-emphasis text-muted-foreground">
                    Fim
                    <Input required type="date" min={startDate || undefined} value={endDate}
                        aria-invalid={periodInvalid} onChange={(event) => setEndDate(event.target.value)} />
                </label>
                <label className="space-y-1 ds-type-metadata-emphasis text-muted-foreground">
                    Moeda
                    <NativeSelect className="w-full ds-type-control" value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
                        <option value="BRL">Real (BRL)</option>
                        <option value="USD">Dólar (USD)</option>
                    </NativeSelect>
                </label>
                <label className="space-y-1 ds-type-metadata-emphasis text-muted-foreground">
                    Objetivo de vendas
                    <ThemeCurrencyInput currency={currency === 'USD' ? 'US$' : 'R$'} className="pl-12 tabular-nums"
                        value={target} onChange={(event) => setTarget(Number(event.target.value))} />
                </label>
                <label className="space-y-1 ds-type-metadata-emphasis text-muted-foreground sm:col-span-2 lg:col-span-4">
                    Descrição (opcional)
                    <Textarea maxLength={2000} value={description} onChange={(event) => setDescription(event.target.value)} />
                </label>
            </div>
            {periodInvalid && (
                <p role="alert" className="ds-type-metadata-emphasis text-destructive-readable">
                    A data final não pode ser anterior à inicial.
                </p>
            )}
            <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onCancel}>Cancelar</Button>
                <Button type="submit" disabled={!complete || saving}>{saving ? 'Salvando…' : 'Salvar campanha'}</Button>
            </div>
        </form>
    );
}
