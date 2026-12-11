'use client';

import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { updateMyProfile } from '@/api-clients/settings';
import { Button } from '@/components/ui/button';
import { WorkspaceFrame, WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { User, Mail, Shield, Phone, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export function ProfileSettings() {
    const { profile, user } = useAuth();
    const [prevProfile, setPrevProfile] = useState(profile);
    const [fullName, setFullName] = useState(profile?.full_name || '');
    const [phone, setPhone] = useState(profile?.phone || '');
    const [saving, setSaving] = useState(false);

    if (prevProfile !== profile) {
        setPrevProfile(profile);
        if (profile) {
            setFullName(profile.full_name || '');
            setPhone(profile.phone || '');
        }
    }

    const handleSave = async () => {
        if (!fullName.trim()) {
            toast.error('Nome não pode estar vazio.');
            return;
        }
        setSaving(true);
        try {
            await updateMyProfile({ full_name: fullName.trim(), phone: phone.trim() });
            toast.success('Perfil atualizado com sucesso!');
        } catch (error) {
            toast.error('Erro ao salvar: ' + (error instanceof Error ? error.message : 'tente novamente.'));
        } finally {
            setSaving(false);
        }
    };

    if (!profile) return null;

    const initials = fullName
        ? fullName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase()
        : user?.email?.charAt(0).toUpperCase() || 'U';

    return (
        <WorkspaceFrame className="ds-settings-form">
            <WorkspacePanelHeader title="Meu Perfil" description="Informações da sua conta pessoal no sistema." />

            <div className="space-y-8">
                {/* Avatar Section */}
                <div className="flex flex-col md:flex-row items-center gap-6 p-6 bg-muted/20 rounded-[var(--radius-panel)] border border-border/50">
                    <div className="relative group">
                        <Avatar className="h-24 w-24 border-2 border-background shadow-card-ui ring-1 ring-border group-hover:ring-primary/50 transition-all">
                            <AvatarImage src={profile.avatar_url || undefined} />
                            <AvatarFallback className="bg-primary/10 text-primary text-page-title font-semibold">
                                {initials}
                            </AvatarFallback>
                        </Avatar>
                        <div className="absolute inset-0 bg-primary/20 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer backdrop-blur-[2px]">
                            <p className="text-metadata-ui font-bold ds-case-default text-white tracking-normal">Alterar</p>
                        </div>
                    </div>
                    <div className="flex-1 text-center md:text-left space-y-2">
                        <div>
                            <h3 className="text-section-title font-semibold text-foreground tracking-normal">{fullName || 'Usuário'}</h3>
                            <p className="text-body-ui text-muted-foreground font-medium">{user?.email}</p>
                        </div>
                        <div className="flex flex-wrap justify-center md:justify-start gap-2">
                            <Badge className="bg-primary/10 text-primary border border-primary/20 font-bold ds-case-default text-metadata-ui tracking-normal px-2.5 py-0.5 rounded-[var(--radius-control)]">
                                <Shield className="h-3 w-3 mr-1" />
                                {profile.role || 'admin'}
                            </Badge>
                            <Badge variant="outline" className="text-metadata-ui font-bold ds-case-default tracking-normal px-2.5 py-0.5 rounded-[var(--radius-control)] border-border">
                                Membro Ativo
                            </Badge>
                        </div>
                    </div>
                </div>

                {/* Fields Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-[var(--ds-card-gap)]">
                    <div className="space-y-2">
                        <Label className="text-muted-foreground text-metadata-ui font-semibold ds-case-default tracking-normal">Nome Completo</Label>
                        <div className="relative group">
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                            <Input
                                aria-label="Nome completo"
                                value={fullName}
                                onChange={e => setFullName(e.target.value)}
                                className="pl-10"
                                placeholder="Digite seu nome completo..."
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-muted-foreground text-metadata-ui font-semibold ds-case-default tracking-normal">Email Principal</Label>
                        <div className="relative group">
                            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                            <Input
                                aria-label="Email principal"
                                value={user?.email || ''}
                                disabled
                                className="pl-10"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-muted-foreground text-metadata-ui font-semibold ds-case-default tracking-normal">Telefone / WhatsApp</Label>
                        <div className="relative group">
                            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                            <Input
                                aria-label="Telefone / WhatsApp"
                                value={phone}
                                onChange={e => setPhone(e.target.value)}
                                className="pl-10"
                                placeholder="(00) 00000-0000"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-muted-foreground text-metadata-ui font-semibold ds-case-default tracking-normal">Nível de Acesso</Label>
                        <div className="relative group">
                            <Shield className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                            <Input
                                aria-label="Nível de acesso"
                                value={profile.role || ''}
                                disabled
                                className="pl-10"
                            />
                        </div>
                    </div>
                </div>

                <div className="flex justify-end pt-4 border-t border-border">
                    <Button onClick={handleSave} disabled={saving} size="lg">
                        {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                        Atualizar Perfil
                    </Button>
                </div>
            </div>
        </WorkspaceFrame>
    );
}
