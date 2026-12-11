import { LinkUnavailable } from '@/components/proposals/LinkUnavailable';

/** FR-19: the portal became the public link. No old link has an equivalent, because no data was migrated. */
export default function ExpiredPortalLinkPage() {
    return <LinkUnavailable title="Este link expirou" message="O portal do cliente foi substituído pelo link da proposta. Peça um novo link ao seu contato comercial." />;
}
