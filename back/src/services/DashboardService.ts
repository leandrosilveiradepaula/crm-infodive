import { CrmApiError } from "../contracts/api-rpc";
import type { DashboardPeriod, DashboardWorkspace } from "../contracts/dashboard";
import { ActorUnavailableError, withActor, type Actor } from "../db/actor";
import { summarizeDashboardCommercial, summarizeDashboardOperations } from "../domain/dashboard";
import { renderDashboardCsv } from "../domain/dashboard-csv";
import { businessQuarter, matchesOpportunityPeriod, opportunityQuarter } from "../domain/opportunity";
import { permissionScope } from "../domain/permission-matrix";
import { createAdminClient } from "../lib/supabase/admin";
import { readDashboardCommercial, readDashboardOperations } from "../repositories/dashboard-repository";

export function createDashboardService(deps: {
    runWithActor?: typeof withActor;
    readCommercial?: typeof readDashboardCommercial;
    readOperations?: typeof readDashboardOperations;
    now?: () => Date;
} = {}) {
    async function readRows(actor: Actor, period: DashboardPeriod, permission: "dashboard:read" | "reports:export") {
        const scope = permissionScope(actor.role, permission);
        if (scope !== "all" && scope !== "own" && scope !== "orders") throw new CrmApiError("CRM_FORBIDDEN");
        const ownerId = scope === "own" ? actor.userId : undefined;
        try {
            return await (deps.runWithActor ?? withActor)(actor, async (tx) => {
                const [commercial, operations] = await Promise.all([
                    scope === "orders" ? null : (deps.readCommercial ?? readDashboardCommercial)(tx, actor, ownerId),
                    (deps.readOperations ?? readDashboardOperations)(tx, actor, ownerId),
                ]);
                const available = new Set(period.quarters);
                for (const deal of commercial?.deals ?? []) {
                    const quarter = opportunityQuarter(deal);
                    if (quarter) available.add(quarter);
                }
                for (const row of [...operations.orders, ...operations.installments]) {
                    const quarter = businessQuarter(row.date);
                    if (quarter) available.add(quarter);
                }
                const deals = commercial?.deals.filter((deal) => matchesOpportunityPeriod(deal, period.quarters)) ?? [];
                const ids = new Set(deals.map((deal) => deal.id));
                const inPeriod = ({ date }: { date: string }) =>
                    period.quarters.length === 0 || period.quarters.includes(businessQuarter(date) ?? "");
                return {
                    quarters: [...available].sort().reverse(),
                    commercial: commercial && { deals, products: commercial.products.filter((product) => ids.has(product.dealId)),
                        tasks: commercial.tasks },
                    orders: operations.orders.filter(inPeriod),
                    installments: operations.installments.filter(inPeriod),
                };
            });
        } catch (error) {
            if (error instanceof ActorUnavailableError) throw new CrmApiError("CRM_UNAUTHENTICATED");
            throw error;
        }
    }

    return {
        async exportCsv(actor: Actor, period: DashboardPeriod) {
            return renderDashboardCsv(await readRows(actor, period, "reports:export"));
        },
        async workspace(actor: Actor, period: DashboardPeriod): Promise<DashboardWorkspace> {
            const { quarters, commercial, orders, installments } = await readRows(actor, period, "dashboard:read");
            return {
                quarters,
                commercial: commercial && summarizeDashboardCommercial(commercial.deals, commercial.products,
                    commercial.tasks, (deps.now ?? (() => new Date()))()),
                operations: { orders: summarizeDashboardOperations(orders), installments: summarizeDashboardOperations(installments) },
            };
        },
    };
}

export class DashboardService {
    static async searchGlobal(userId:string,organizationId:string,query:string){
        const term=typeof query==='string'?query.trim():'';
        if(term.length<2||term.length>100)return {deals:[],customers:[]};
        const supabase=createAdminClient();
        const {data:actor,error}=await supabase.from('profiles').select('role,status,organization_id').eq('id',userId).eq('organization_id',organizationId).maybeSingle();
        if(error||!actor||actor.organization_id!==organizationId||actor.status!=='active'||!['admin','manager','vendedor','support'].includes(actor.role))throw Error('Consulta não autorizada.');
        const pattern='%'+term.replace(/[\\%_]/g,'\\$&')+'%';
        function dealQuery(column:'title'|'company'){
            let q=supabase.from('deals').select('id,title,company,stage,value,owner_id,organization_id')
                .eq('organization_id',organizationId).ilike(column,pattern);
            if(!['admin','manager'].includes(actor!.role))q=q.eq('owner_id',userId);
            return q.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(5);
        }
        const [titles,companies,accounts]=await Promise.all([dealQuery('title'),dealQuery('company'),
            supabase.from('accounts').select('id,name,segment,status,organization_id').eq('organization_id',organizationId)
                .ilike('name',pattern).order('name').order('id').limit(5)]);
        if(titles.error||companies.error||accounts.error||!Array.isArray(titles.data)||!Array.isArray(companies.data)||!Array.isArray(accounts.data))
            throw Error('Pesquisa indisponível.');
        const deals=[...new Map([...titles.data,...companies.data].map(d=>[d.id,d])).values()].slice(0,5);
        if(deals.some(d=>d.organization_id!==organizationId||(!['admin','manager'].includes(actor.role)&&d.owner_id!==userId))||
            accounts.data.some(a=>a.organization_id!==organizationId))throw Error('Pesquisa inconsistente.');
        return {deals:deals.map(({id,title,company,stage,value})=>({id,title,company,stage,value})),
            customers:accounts.data.map(({id,name,segment,status})=>({id,name,segment,status}))};
    }
}
