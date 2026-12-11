'use client';

import { useSyncExternalStore } from 'react';
import { useTheme } from 'next-themes';
import { Building2, ClipboardList, Database, Settings, Users } from 'lucide-react';
import { usePermissions } from '@/hooks/usePermissions';
import { useAuth } from '@/hooks/useAuth';
import { DeliveryChecklistSettings } from '@/components/settings/DeliveryChecklistSettings';
import { OrganizationSettings } from '@/components/settings/OrganizationSettings';
import { OrganizationThemeSettings } from '@/components/settings/OrganizationThemeSettings';
import { ProfileSettings } from '@/components/settings/ProfileSettings';
import { UsersSettings } from '@/components/settings/UsersSettings';
import { AuditLogTab } from '@/components/settings/AuditLogTab';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { PageHeader } from '@/components/layout/PageHeader';
import { WorkspaceFrame, WorkspacePanel } from '@/components/layout/WorkspaceComposition';

const emptySubscribe = () => () => {};

function PersonalAppearance() {
    const { theme, setTheme } = useTheme();
    const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
    return <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-[var(--ds-card-padding-inline)]">
            <Label htmlFor="personal-dark-mode">Modo escuro pessoal</Label>
            <Switch id="personal-dark-mode" checked={mounted && theme === 'dark'} disabled={!mounted}
                onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')} />
        </div>
        <OrganizationThemeSettings />
    </div>;
}

export function SettingsClientPage() {
    const { can } = usePermissions();
    const { loading } = useAuth();
    const manageOrganization = can('settings:manage_organization');
    if (loading) return <p role="status" className="text-body-ui">Carregando configurações...</p>;
    return <WorkspaceFrame>
        <PageHeader title="Configurações" description="Dados da Organização, equipe e preferências pessoais." />
        <Tabs defaultValue={manageOrganization ? 'organization' : 'profile'} className="w-full">
            <TabsList layout="workspace" aria-label="Seções de configurações" className="mb-3">
                {manageOrganization && <TabsTrigger value="organization"><Building2 className="h-4 w-4" /> Organização</TabsTrigger>}
                {manageOrganization && <TabsTrigger value="delivery-checklists"><ClipboardList className="h-4 w-4" /> Checklist de entrega</TabsTrigger>}
                <TabsTrigger value="profile"><Settings className="h-4 w-4" /> Perfil</TabsTrigger>
                {can('settings:manage_users') && <TabsTrigger value="users"><Users className="h-4 w-4" /> Equipe</TabsTrigger>}
                {can('audit:view') && <TabsTrigger value="audit"><Database className="h-4 w-4" /> Auditoria</TabsTrigger>}
            </TabsList>
            <WorkspacePanel>
                {manageOrganization && <TabsContent value="organization" className="mt-0"><OrganizationSettings /></TabsContent>}
                {manageOrganization && <TabsContent value="delivery-checklists" className="mt-0"><DeliveryChecklistSettings /></TabsContent>}
                <TabsContent value="profile" className="mt-0 space-y-6"><ProfileSettings /><PersonalAppearance /></TabsContent>
                {can('settings:manage_users') && <TabsContent value="users" className="mt-0"><UsersSettings /></TabsContent>}
                {can('audit:view') && <TabsContent value="audit" className="mt-0"><AuditLogTab /></TabsContent>}
            </WorkspacePanel>
        </Tabs>
    </WorkspaceFrame>;
}
