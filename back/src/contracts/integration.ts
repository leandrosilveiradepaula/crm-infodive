export interface Integration {
    id:string;
    name:string;
    provider:string;
    status:string|null;
    lastSync:string|null;
}
export interface ApiKey {
    id:string;
    name:string;
    status:string|null;
    created_at:string|null;
}
export type WebhookEvent='deal.created'|'deal.updated';
export interface Webhook {
    id:string;
    destination:string;
    events:string[];
    status:string|null;
    created_at:string|null;
    last_triggered:string|null;
    draft:boolean;
    canDelete:boolean;
}
export interface WebhookDraftInput {url:string;events:string[];status?:string;}
