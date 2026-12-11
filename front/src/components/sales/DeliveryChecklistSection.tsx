'use client';

import { useEffect, useId, useState } from 'react';
import { ACCEPTANCE_CHECKLIST, type AcceptanceChecklistKey } from '@crm/back/contracts/acceptance-term';
import { EMPTY_DELIVERY_CHECKLIST, type DeliveryChecklist, type DeliveryDetails } from '@crm/back/contracts/handover';
import {
    createDeliveryChecklist, downloadAcceptanceTerm, getDeliveryChecklist, issueAcceptanceTerm, updateDeliveryChecklist,
} from '@/api-clients/delivery';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';

export type DeliveryPermissions = { read: boolean; create: boolean; edit: boolean };

const STATUS_LABELS = { pending: 'Pendente', in_progress: 'Em andamento', completed: 'Concluído' };
const STEPS = Object.keys(ACCEPTANCE_CHECKLIST) as AcceptanceChecklistKey[];
const failureMessage = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível acessar o checklist.';

export function DeliveryChecklistSection({ orderId, permissions }: { orderId: string; permissions: DeliveryPermissions }) {
    const id = useId();
    const [details, setDetails] = useState<DeliveryDetails>();
    const [responsible, setResponsible] = useState('');
    const [steps, setSteps] = useState(EMPTY_DELIVERY_CHECKLIST);
    const [failure, setFailure] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let active = true;
        void getDeliveryChecklist(orderId).then(data => {
            if (!active) return;
            setDetails(data);
            setResponsible(data.checklist?.responsible_id ?? '');
            setSteps(data.checklist?.checklist ?? EMPTY_DELIVERY_CHECKLIST);
        }, error => { if (active) setFailure(failureMessage(error)); });
        return () => { active = false; };
    }, [orderId, reload]);

    const checklist = details?.checklist;
    const canWrite = checklist ? permissions.edit : permissions.create;
    const changed = !!checklist && (responsible !== checklist.responsible_id || STEPS.some(key => steps[key] !== checklist.checklist[key]));

    async function run(action: () => Promise<DeliveryChecklist | void>) {
        if (!details) return;
        setBusy(true);
        setFailure(null);
        try {
            const saved = await action();
            if (saved) {
                setDetails({ ...details, checklist: saved });
                setResponsible(saved.responsible_id);
                setSteps(saved.checklist);
            }
        } catch (error) {
            setFailure(failureMessage(error));
        } finally {
            setBusy(false);
        }
    }

    function refresh() {
        setFailure(null);
        setReload(value => value + 1);
    }

    return (
        <section aria-labelledby={id} className="space-y-3 border-t border-border pt-4">
            <h4 id={id} className="ds-type-section-title">Checklist de entrega</h4>
            {!details && !failure && <p role="status">Carregando checklist…</p>}
            {failure && (
                <div className="space-y-2">
                    <p role="alert" className="ds-type-body text-destructive-readable">{failure}</p>
                    <Button variant="outline" size="sm" onClick={refresh}>Recarregar checklist</Button>
                </div>
            )}
            {details && (
                <>
                    {canWrite && (
                        <div className="space-y-1">
                            <Label htmlFor={id + '-responsible'}>Responsável pela entrega</Label>
                            <NativeSelect id={id + '-responsible'} className="ds-type-control" value={responsible} disabled={busy}
                                onChange={event => setResponsible(event.target.value)}>
                                <option value="">Selecione</option>
                                {checklist && !details.assignees.some(person => person.id === checklist.responsible_id) &&
                                    <option value={checklist.responsible_id} disabled>{checklist.responsible_name}</option>}
                                {details.assignees.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
                            </NativeSelect>
                        </div>
                    )}
                    {checklist ? (
                        <>
                            <p className="ds-type-body">{STATUS_LABELS[checklist.status]}{!canWrite && ` · ${checklist.responsible_name}`}</p>
                            <div className="space-y-2">
                                {STEPS.map(key => (
                                    <div key={key} className="flex items-center gap-2">
                                        <Checkbox id={id + key} checked={steps[key]} disabled={!canWrite || busy}
                                            onCheckedChange={value => setSteps(previous => ({ ...previous, [key]: value === true }))} />
                                        <Label htmlFor={id + key}>{ACCEPTANCE_CHECKLIST[key]}</Label>
                                    </div>
                                ))}
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {canWrite && (
                                    <>
                                        <Button size="sm" disabled={!changed || !responsible || busy}
                                            onClick={() => void run(() => updateDeliveryChecklist(orderId, {
                                                responsible_id: responsible, checklist: steps, revision: checklist.revision,
                                            }))}>Salvar checklist</Button>
                                        <Button variant="outline" size="sm" disabled={changed || busy}
                                            onClick={() => void run(() => issueAcceptanceTerm(orderId, checklist.revision))}>
                                            {checklist.acceptance_term_file_id ? 'Emitir novo termo' : 'Emitir termo de aceite'}
                                        </Button>
                                    </>
                                )}
                                {checklist.acceptance_term_file_id && (
                                    <Button variant="outline" size="sm" disabled={busy}
                                        onClick={() => void run(() => downloadAcceptanceTerm(orderId))}>Baixar termo de aceite</Button>
                                )}
                            </div>
                        </>
                    ) : canWrite ? (
                        <Button size="sm" disabled={!responsible || busy}
                            onClick={() => void run(() => createDeliveryChecklist(orderId, responsible))}>Criar checklist</Button>
                    ) : (
                        <p className="ds-type-body">Checklist ainda não iniciado.</p>
                    )}
                </>
            )}
        </section>
    );
}
