import { WorkspaceFrame, WorkspacePanel, WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';

/** This client previously simulated security actions with local state.
 * Never infer account security or device sessions without provider evidence. */
export const SecurityTab = () => (
    <WorkspaceFrame className="ds-settings-form">
        <WorkspacePanelHeader title="Segurança da conta" description="Os recursos abaixo precisam de integração real com o provedor de autenticação. Esta tela não confirma o estado de segurança da sua conta." />
        <WorkspacePanel>
            <WorkspacePanelHeader title="Autenticação de Dois Fatores (2FA)" as="h3" />
            <p className="ds-type-body text-muted-foreground">Consulta e gerenciamento indisponíveis neste painel. Nenhuma alteração de 2FA é realizada aqui.</p>
        </WorkspacePanel>
        <WorkspacePanel>
            <WorkspacePanelHeader title="Alterar Senha" as="h3" />
            <p className="ds-type-body text-muted-foreground">A alteração de senha não está integrada a este painel. Nenhuma senha será solicitada ou alterada por esta tela.</p>
        </WorkspacePanel>
        <WorkspacePanel>
            <WorkspacePanelHeader title="Sessões Ativas" as="h3" />
            <p className="ds-type-body text-muted-foreground">A consulta e o encerramento de sessões reais não estão disponíveis neste painel. Não há dispositivos verificados para exibir.</p>
        </WorkspacePanel>
    </WorkspaceFrame>
);
