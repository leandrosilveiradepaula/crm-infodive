'use client';

import type { Contact } from '@crm/back/contracts/contact';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { DirectoryMobileDetails } from '@/components/layout/DirectoryMobileDetails';
import { Pencil, Trash2, Mail, Phone } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ContactsTableProps {
    contacts: Contact[];
    onEdit?: (contact: Contact) => void;
    onDelete?: (id: string) => void;
}

export function ContactsTable({ contacts, onEdit, onDelete }: ContactsTableProps) {
    return (
        <div role="region" aria-label="Tabela de contatos" tabIndex={0} data-qa-region="directory-table" className="min-w-0 max-w-full overflow-x-auto focus-ring bg-card border border-border rounded-[var(--radius-panel)]">
            <table aria-label="Contatos" className="w-full md:min-w-[var(--ds-directory-table-min-width)] ds-directory-data ds-type-table ds-directory-responsive">
                <thead>
                    <tr className="border-b border-border bg-muted/30">
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Nome</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">E-mail</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Telefone</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Empresa</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Cargo</th>
                        <th scope="col" className="text-right ds-type-table-heading text-muted-foreground">Ações</th>
                    </tr>
                </thead>
                <tbody>
                    {contacts.map((contact, i) => {
                        const initials = contact.name
                            .split(' ')
                            .slice(0, 2)
                            .map((n) => n[0])
                            .join('')
                            .toUpperCase();

                        const email = contact.email ? (
                            <a href={`mailto:${contact.email}`} className="flex items-center gap-1.5 text-metadata-ui text-muted-foreground hover:text-primary transition-colors">
                                <Mail className="h-3 w-3 shrink-0" />
                                <span className="ds-directory-field">{contact.email}</span>
                            </a>
                        ) : <span className="text-metadata-ui text-muted-foreground">—</span>;
                        const phone = contact.mobile_phone ? (
                            <a href={`tel:${contact.mobile_phone}`} className="flex items-center gap-1.5 text-metadata-ui text-muted-foreground hover:text-foreground transition-colors">
                                <Phone className="h-3 w-3 shrink-0" />
                                <span className="ds-directory-field">{contact.mobile_phone}</span>
                            </a>
                        ) : <span className="text-metadata-ui text-muted-foreground">—</span>;
                        return (
                            <tr
                                key={contact.id}
                                className={cn(
                                    'border-b border-border/50 hover:bg-muted/20 transition-colors',
                                    i === contacts.length - 1 && 'border-b-0'
                                )}
                            >
                                <td>
                                    <div className="flex items-center gap-3">
                                        <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center shrink-0 text-metadata-ui font-semibold text-primary-foreground shadow-control-ui">
                                            {initials}
                                        </div>
                                        <p className="font-bold text-foreground text-body-ui ds-directory-field">{contact.name}</p>
                                    </div>
                                    <DirectoryMobileDetails fields={[
                                        ['E-mail', email], ['Telefone', phone],
                                        ['Empresa', contact.account?.name || '—'], ['Cargo', contact.role || '—'],
                                    ]} />
                                </td>
                                <td>
                                    {email}
                                </td>
                                <td>
                                    {phone}
                                </td>
                                <td className="text-metadata-ui text-muted-foreground font-medium ds-directory-field">
                                    {contact.account?.name || '—'}
                                </td>
                                <td className="text-metadata-ui text-muted-foreground">
                                    {contact.role || '—'}
                                </td>
                                <td>
                                    <div className="flex justify-end"><RowActionsMenu label={`Ações do contato ${contact.name}`} actions={[
                                    onEdit && {label:'Editar', ariaLabel:`Editar contato ${contact.name}`, icon:Pencil, onAction:()=>onEdit(contact)},
                                    onDelete && {label:'Excluir', ariaLabel:`Excluir contato ${contact.name}`, icon:Trash2, destructive:true, onAction:()=>onDelete(contact.id)}
                                ]} /></div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {contacts.length === 0 && (
                <div className="text-center py-12 text-muted-foreground text-body-ui">Nenhum contato encontrado.</div>
            )}
        </div>
    );
}
