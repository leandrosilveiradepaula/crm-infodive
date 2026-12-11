import { callDomainApi } from "./rpc-client";

const ENDPOINT = "/api/crm/dashboard";

export interface GlobalSearchResult {
    deals: Array<{
        id: string;
        title: string;
        company: string;
        stage: string;
        value: number;
    }>;
    customers: Array<{
        id: string;
        name: string;
        segment: string | null;
        status: string | null;
    }>;
}

export async function searchGlobal(query: string): Promise<GlobalSearchResult> {
    return callDomainApi<GlobalSearchResult>(ENDPOINT, 'searchGlobal', [query]);
}
