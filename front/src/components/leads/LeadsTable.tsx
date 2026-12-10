'use client';

import type { Lead } from '@crm/back/contracts/lead';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { DirectoryMobileDetails } from '@/components/layout/DirectoryMobileDetails';
import { Pencil, Trash2, ArrowRightLeft, User } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LeadsTableProps {
    leads: Lead[];
    canEdit?: boolean;
    canDelete?: boolean;
    onEdit: (lead: Lead) => void;
    onDelete: (lead: Lead) => void;
    onConvert: (lead: Lead) => void;
}

const statusColors: Record<string, string> = {
    Novo: 'bg-surface-subtle text-foreground border-border',
    Qualificado: 'bg-surface-subtle text-foreground border-border',
    Convertido: 'bg-success-subtle text-foreground border-border',
    Perdido: 'bg-destructive-subtle text-foreground border-border',
};

export function LeadsTable({ leads, canEdit = true, canDelete = true, onEdit, onDelete, onConvert }: LeadsTableProps) {
    return (
        <div role="region" aria-label="Tabela de leads" tabIndex={0} data-qa-region="directory-table" className="min-w-0 max-w-full overflow-x-auto focus-ring bg-card border border-border rounded-[var(--radius-panel)]">
            <table aria-label="Leads" className="w-full md:min-w-[var(--ds-directory-table-min-width)] ds-directory-data ds-type-table ds-directory-responsive">
                <thead>
                    <tr className="border-b border-border bg-muted/30">
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Contato</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Empresa</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">E-mail</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Status</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Interesse</th>
                        <th scope="col" className="text-right ds-type-table-heading text-muted-foreground">Ações</th>
                    </tr>
                </thead>
                <tbody>
                    {leads.map((lead, i) => {
                        const status = <span className={cn(
                            'px-2 py-0.5 rounded-full text-metadata-ui font-medium',
                            statusColors[lead.status] || 'bg-muted text-muted-foreground'
                        )}>{lead.status}</span>;
                        return (
                            <tr
                                key={lead.id}
                                className={cn(
                                    'border-b border-border/50 hover:bg-muted/20 transition-colors',
                                    i === leads.length - 1 && 'border-b-0'
                                )}
                            >
                                <td>
                                    <div className="flex items-center gap-3">
                                        <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                                            <User className="h-4 w-4 text-primary" />
                                        </div>
                                        <div>
                                            <p className="font-bold text-foreground text-body-ui leading-tight">{lead.contact_name}</p>
                                            {lead.phone && <p className="text-metadata-ui text-muted-foreground">{lead.phone}</p>}
                                        </div>
                                    </div>
                                    <DirectoryMobileDetails fields={[
                                        ['Empresa', lead.company || '—'], ['E-mail', lead.email || '—'],
                                        ['Status', status], ['Interesse', lead.interest || '—'],
                                    ]} />
                                </td>
                                <td className="text-metadata-ui text-muted-foreground font-medium ds-directory-field">
                                    {lead.company || '—'}
                                </td>
                                <td className="text-metadata-ui text-muted-foreground ds-directory-field">
                                    {lead.email || '—'}
                                </td>
                                <td>
                                    {status}
                                </td>
                                <td className="text-metadata-ui text-muted-foreground ds-directory-field">
                                    {lead.interest || '—'}
                                </td>
                                <td>
                                    <div className="flex justify-end"><RowActionsMenu label={`Ações do lead ${lead.contact_name || lead.company || ''}`} actions={[
                                        // Story 6.2 will enable conversion against the new database.
                                        canEdit && (lead.status === 'Novo' || lead.status === 'Qualificado') && {label:'Converter', ariaLabel:`Converter lead ${lead.contact_name || lead.company || ''}`, icon:ArrowRightLeft, onAction:()=>onConvert(lead)},
                                        canEdit && {label:'Editar', ariaLabel:`Editar lead ${lead.contact_name || lead.company || ''}`, icon:Pencil, disabled:lead.status === 'Convertido', onAction:()=>onEdit(lead)},
                                        canDelete && {label:'Excluir', ariaLabel:`Excluir lead ${lead.contact_name || lead.company || ''}`, icon:Trash2, destructive:true, disabled:lead.status === 'Convertido', onAction:()=>onDelete(lead)}
                                    ]} /></div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {leads.length === 0 && (
                <div className="text-center py-12 text-muted-foreground text-body-ui">Nenhum lead encontrado.</div>
            )}
        </div>
    );
}
