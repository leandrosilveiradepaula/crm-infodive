'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { DELIVERY_TYPE_LABELS, deliveryTypeSchema, type DeliveryTemplates, type DeliveryType } from '@crm/back/contracts/handover';
import { listDeliveryTemplates, saveDeliveryTemplate } from '@/api-clients/delivery';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const failureMessage = (error: unknown) => error instanceof Error ? error.message : 'Não foi possível acessar o modelo de checklist.';

function TemplateForm({ type, template }: { type: DeliveryType; template: DeliveryTemplates[DeliveryType] }) {
    const id = useId();
    const [saved, setSaved] = useState(template);
    const [text, setText] = useState(template.labels.join('\n'));
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);
    const labels = text.split(/\r?\n/).map(label => label.trim()).filter(Boolean);
    const changed = labels.join('\n') !== saved.labels.join('\n');

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setBusy(true);
        setFailure(null);
        setSuccess(false);
        try {
            const templates = await saveDeliveryTemplate({ type, labels, revision: saved.revision });
            setSaved(templates[type]);
            setText(templates[type].labels.join('\n'));
            setSuccess(true);
        } catch (error) {
            setFailure(failureMessage(error));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form onSubmit={submit} className="space-y-2 rounded-[var(--radius-panel)] border border-border p-[var(--ds-card-padding-inline)]">
            <Label htmlFor={id}>{DELIVERY_TYPE_LABELS[type]}</Label>
            <Textarea id={id} rows={6} value={text} disabled={busy} onChange={event => {
                setText(event.target.value);
                setSuccess(false);
            }} />
            {failure && <p role="alert" className="text-destructive-readable">{failure}</p>}
            {success && <p role="status">Modelo salvo.</p>}
            <Button type="submit" disabled={busy || !changed || labels.length === 0}>
                Salvar modelo de {DELIVERY_TYPE_LABELS[type]}
            </Button>
        </form>
    );
}

export function DeliveryChecklistSettings() {
    const [templates, setTemplates] = useState<DeliveryTemplates>();
    const [failure, setFailure] = useState<string | null>(null);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let active = true;
        void listDeliveryTemplates().then(data => {
            if (active) setTemplates(data);
        }, error => { if (active) setFailure(failureMessage(error)); });
        return () => { active = false; };
    }, [reload]);

    return (
        <section className="space-y-4">
            <h2 className="ds-type-section-title">Modelos de checklist de entrega</h2>
            <p className="ds-type-body">Escreva um item por linha. As alterações se aplicam aos checklists criados depois de salvar.</p>
            {!templates && !failure && <p role="status">Carregando modelos…</p>}
            {failure && <p role="alert" className="text-destructive-readable">{failure}</p>}
            {templates && <div className="grid gap-4 lg:grid-cols-3">
                {deliveryTypeSchema.options.map(type => <TemplateForm key={type} type={type} template={templates[type]} />)}
            </div>}
            {(templates || failure) && <Button variant="outline" onClick={() => {
                setTemplates(undefined);
                setFailure(null);
                setReload(value => value + 1);
            }}>Recarregar modelos</Button>}
        </section>
    );
}
