export interface DealRoom {
    id: string;
    deal_id: string;
    access_token: string;
    is_active: boolean;
    theme_color: string;
    last_accessed_at?: string;
    created_at: string;
}

export interface PublicDealRoomData {
    room: {
        id: string;
        theme_color: string;
        company_logo_url?: string;
    };
    deal: {
        title: string;
        value: number;
        company: string;
        expected_close_date: string;
        owner: {
            name: string;
            email: string;
            phone?: string;
            avatar?: string;
        };
        products: Array<Record<string, unknown>>;
    };
}
