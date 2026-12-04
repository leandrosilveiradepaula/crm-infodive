export interface Handover {
    id: string;
    deal_id: string;
    technical_lead_id?: string;
    status: 'pending' | 'in_progress' | 'completed';
    checklist_data: Record<string, boolean>;
    acceptance_term_url?: string;
    completed_at?: string;
    created_at: string;
    created_by: string;
    deal?: {
        title: string;
        customer: {
            name: string;
        };
    };
}
