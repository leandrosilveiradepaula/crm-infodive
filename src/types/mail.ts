export type MailFolder='inbox'|'sent'|'drafts'|'spam'|'trash';
export interface MailSummary {
    id:string;
    sender:{name:string;email:string;avatar:string};
    subject:string;
    preview:string;
    date:string;
    read:boolean;
    labels:string[];
    hasAttachment:boolean;
}
export interface MailMessage extends MailSummary {
    body:string;
    truncated:boolean;
}

export interface MailProfile {displayName:string;email:string|null;userPrincipalName:string|null;}
