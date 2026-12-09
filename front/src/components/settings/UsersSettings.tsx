'use client';

import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getTeamMembers, createTeamMember, updateTeamMember } from '@/api-clients/team';
import { usePermissions } from '@/hooks/usePermissions';
import { ArchiveUserModal } from './ArchiveUserModal';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Loader2, RefreshCw, Clock, AlertCircle, Users, UserMinus, Edit2 } from 'lucide-react';
import { toast } from 'sonner';
import { TeamMemberDialog } from './EditUserModal';
import type { TeamMember, TeamMemberFields } from '@crm/back/contracts/team';

const ROLE_LABELS: Record<string, string> = {
    admin: 'Administrador',
    vendedor: 'Vendedor',
    operacoes: 'Operações',
};

const ROLE_COLORS: Record<string, string> = {
    admin: 'bg-primary/15 text-primary border-primary/20',
    vendedor: 'bg-success/15 text-success-readable border-success/20',
    operacoes: 'bg-warning/15 text-warning-readable border-warning/20',
};

const lastLoginFormat = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
});

export function UsersSettings() {
    const { can } = usePermissions();
    return can('settings:manage_users') ? <TeamSettingsPanel /> : <p role="alert">Sem permissão para gerenciar a equipe.</p>;
}

function TeamSettingsPanel() {
    const [users, setUsers] = useState<TeamMember[]>([]);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [archivingUser, setArchivingUser] = useState<TeamMember | null>(null);
    const [editingUser, setEditingUser] = useState<TeamMember | null>(null);
    const refreshButton = useRef<HTMLButtonElement>(null);
    const [creating, setCreating] = useState(false);
    const { profile: currentUser } = useAuth();

    const fetchUsers = async () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            setUsers(await getTeamMembers());
        } catch (err: unknown) {
            setErrorMsg(err instanceof Error && err.message ? err.message : 'Erro ao carregar usuários.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchUsers(); }, []);

    const handleSave = async (fields: TeamMemberFields) => {
        if (editingUser) await updateTeamMember({ id: editingUser.id, ...fields });
        else await createTeamMember(fields);
        toast.success(editingUser ? 'Usuário atualizado com sucesso!' : 'Usuário cadastrado com sucesso!');
        await fetchUsers();
    };

    const handleArchiveSuccess = async () => {
        toast.success('Usuário arquivado com sucesso!');
        await fetchUsers();
    };

    return (
        <>
            <div className="space-y-6">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 bg-primary/10 rounded-[var(--radius-panel)]">
                            <Users className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                            <h3 className="text-section-title font-semibold text-foreground tracking-normal">Equipe & Acessos</h3>
                            <p className="text-metadata-ui text-muted-foreground font-medium">Gerencie quem tem acesso à conta e suas permissões.</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button type="button" onClick={() => setCreating(true)}>Cadastrar usuário</Button>
                        <Button ref={refreshButton} aria-label="Atualizar equipe" variant="ghost" size="icon" onClick={fetchUsers} className="text-muted-foreground hover:bg-muted/50 rounded-[var(--radius-panel)] h-11 w-11" disabled={loading}>
                            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                    </div>
                </div>

                <div className="space-y-4">
                    {loading ? (
                        <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
                    ) : errorMsg ? (
                        <div className="flex flex-col items-center gap-3 p-8 text-center bg-muted/10 rounded-[var(--radius-panel)] border border-border">
                            <AlertCircle className="h-8 w-8 text-destructive-readable" />
                            <p className="text-body-ui font-bold text-destructive-readable">Erro ao carregar usuários</p>
                            <p className="text-metadata-ui text-muted-foreground">{errorMsg}</p>
                            <Button variant="outline" size="sm" onClick={fetchUsers}>Tentar novamente</Button>
                        </div>
                    ) : users.length === 0 ? (
                        <div className="flex flex-col items-center gap-3 p-12 text-center bg-muted/10 rounded-[var(--radius-panel)] border border-border border-dashed">
                            <p className="text-body-ui text-muted-foreground">Nenhum usuário encontrado.</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-3">
                            {users.map((user) => (
                                <div key={user.id} className="flex items-center justify-between p-4 bg-card rounded-[var(--radius-panel)] border border-border hover:border-primary/30 transition-all group">
                                    <div className="flex items-center gap-4">
                                        <div className="relative">
                                            <Avatar className="h-12 w-12 border border-border group-hover:border-primary/30 transition-all">
                                                <AvatarFallback className="bg-primary/10 text-primary font-semibold text-body-ui">
                                                    {user.name?.charAt(0) || 'U'}
                                                </AvatarFallback>
                                            </Avatar>
                                            {user.id === currentUser?.id && (
                                                <div className="absolute -bottom-1 -right-1 h-4 w-4 bg-success rounded-full border-2 border-background flex items-center justify-center" title="Você">
                                                    <div className="h-1 w-1 bg-white rounded-full animate-pulse" />
                                                </div>
                                            )}
                                        </div>
                                        <div>
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <p className="text-body-ui font-semibold text-foreground tracking-normal">{user.name}</p>
                                                <div className="flex flex-wrap gap-1.5 mt-0.5">
                                                    {[user.role].map((role, idx) => (
                                                        <Badge key={idx} className={`text-metadata-ui border font-semibold ds-case-default tracking-normal px-2 py-0.5 rounded-[var(--radius-control)] ${ROLE_COLORS[role] || ROLE_COLORS.vendedor}`}>
                                                            {ROLE_LABELS[role] || role}
                                                        </Badge>
                                                    ))}
                                                    {user.status === 'archived' && (
                                                        <Badge className="text-metadata-ui border font-semibold ds-case-default tracking-normal px-2 py-0.5 rounded-[var(--radius-control)] bg-destructive/10 text-destructive-readable border-destructive/20">
                                                            Arquivado
                                                        </Badge>
                                                    )}
                                                </div>
                                            </div>
                                            <p className="text-metadata-ui text-muted-foreground font-medium mt-1">{user.email}</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-6">
                                        <div className="hidden lg:flex flex-col items-end gap-1">
                                            <p className="text-metadata-ui ds-case-default font-bold text-muted-foreground tracking-normal">Último Acesso</p>
                                            <div className="flex items-center gap-1.5 text-metadata-ui text-foreground">
                                                <Clock className="h-3 w-3 text-muted-foreground" />
                                                <span>{user.lastLoginAt ? lastLoginFormat.format(new Date(user.lastLoginAt)) : 'Nunca entrou'}</span>
                                            </div>
                                        </div>
                                        <div className="w-px h-8 bg-border hidden md:block" />
                                        <RowActionsMenu label={`Ações do usuário ${user.name}`} actions={[
                                            {label:'Editar usuário',icon:Edit2,disabled:user.status === 'archived',onAction:()=>setEditingUser(user)},
                                            {label:'Arquivar usuário',icon:UserMinus,destructive:true,disabled:user.id === currentUser?.id || user.status === 'archived',onAction:()=>setArchivingUser(user)}
                                        ]} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
            {archivingUser && <ArchiveUserModal key={archivingUser.id} user={archivingUser} otherUsers={users}
                onClose={() => setArchivingUser(null)} onReturnFocus={() => refreshButton.current?.focus()} onSuccess={handleArchiveSuccess} />}
            {(creating || editingUser) && <TeamMemberDialog key={editingUser?.id ?? 'new'} member={editingUser}
                onClose={() => { setCreating(false); setEditingUser(null); }} onReturnFocus={() => refreshButton.current?.focus()} onSave={handleSave} />}
        </>
    );
}
