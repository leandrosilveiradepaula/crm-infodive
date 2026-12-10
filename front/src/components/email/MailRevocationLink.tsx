import { MAIL_REVOKE_URL } from '@crm/back/contracts/mail';

export function MailRevocationLink() {
    return <a href={MAIL_REVOKE_URL} target="_blank" rel="noopener noreferrer" className="underline">
        {new URL(MAIL_REVOKE_URL).host}
    </a>;
}
