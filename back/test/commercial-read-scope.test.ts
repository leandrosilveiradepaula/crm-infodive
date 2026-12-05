import { describe,expect,it,vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCommercialScope,readScopedOrderRows,requireCompleteCommercialRows } from '../src/lib/commercial-read-scope';
import { readFileSync,existsSync } from 'node:fs';
import { resolve } from 'node:path';
const repoRoot = resolve(__dirname, '../..');
const backRoot = resolve(__dirname, '..');
const ctx={userId:'actor',organizationId:'org'};
const own={id:'order',organization_id:'org',deal_id:'deal',deal:{id:'deal',organization_id:'org',owner_id:'actor',account_id:null,customer:null},items:[],installments:[]};
interface MockQuery {
    select: ReturnType<typeof vi.fn>;
    eq: ReturnType<typeof vi.fn>;
    neq: ReturnType<typeof vi.fn>;
    order: ReturnType<typeof vi.fn>;
    limit: ReturnType<typeof vi.fn>;
    maybeSingle: ReturnType<typeof vi.fn>;
    then: (resolve: (value: { data: unknown; count: number | null; error: unknown }) => unknown) => Promise<unknown>;
}
function dbFor(data:unknown,count:number|null,error:unknown=null){
    const q={} as MockQuery;
    for(const name of ['select','eq','neq','order','limit'] as const)q[name]=vi.fn(()=>q);
    q.maybeSingle=vi.fn(async()=>({data,error}));
    q.then=(resolve)=>Promise.resolve({data,count,error}).then(resolve);
    return {db:{from:vi.fn(()=>q)} as unknown as SupabaseClient,q};
}
describe('commercial ownership and complete reads',()=>{
    it.each([['admin',true],['manager',true],['vendedor',false],['support',false]])('reads current %s scope',(role,viewAll)=>{
        const {db,q}=dbFor({role,status:'active',organization_id:'org'},1);
        return readCommercialScope(db,ctx).then(scope=>{
            expect(scope.viewAll).toBe(viewAll);
            expect(q.eq).toHaveBeenCalledWith('id',ctx.userId);
            expect(q.eq).toHaveBeenCalledWith('organization_id',ctx.organizationId);
        });
    });
    it.each([{role:'invented',status:'active',organization_id:'org'},{role:'admin',status:'inactive',organization_id:'org'},{role:'admin',status:'active',organization_id:'other'},null])('rejects untrusted profile %#',async row=>{
        await expect(readCommercialScope(dbFor(row,1).db,ctx)).rejects.toThrow();
    });
    it('filters through the linked opportunity and checks the returned scope',async()=>{
        const {db,q}=dbFor([own],1);
        await expect(readScopedOrderRows(db,{...ctx,viewAll:false},{orderId:'order'})).resolves.toEqual([own]);
        expect(q.select.mock.calls[0][0]).toContain('deal:deals!inner');
        expect(q.eq).toHaveBeenCalledWith('deal.owner_id','actor');
        expect(q.eq).toHaveBeenCalledWith('deal.organization_id','org');
        expect(q.eq).toHaveBeenCalledWith('id','order');
    });
    it.each([
        {...own,organization_id:'other'},
        {...own,deal:{...own.deal,owner_id:'other'}},
        {...own,deal:{...own.deal,organization_id:'other'}},
        {...own,deal:null},
        {...own,items:[{organization_id:'other',sales_order_id:'order'}]},
        {...own,installments:[{organization_id:'org',sales_order_id:'other'}]},
        {...own,deal:{...own.deal,account_id:'company',customer:{id:'company',organization_id:'other'}}},
    ])('refuses inconsistent or unauthorized nested row %#',async row=>{
        await expect(readScopedOrderRows(dbFor([row],1).db,{...ctx,viewAll:false})).rejects.toThrow();
    });
    it('retains a genuine unlinked order only for management',async()=>{
        const row={...own,deal_id:null,deal:null};
        await expect(readScopedOrderRows(dbFor([row],1).db,{...ctx,viewAll:true})).resolves.toEqual([row]);
        await expect(readScopedOrderRows(dbFor([row],1).db,{...ctx,viewAll:false})).rejects.toThrow();
    });
    it('rejects truncated, duplicated and unconfirmed results',async()=>{
        expect(()=>requireCompleteCommercialRows([],1,null)).toThrow();
        expect(()=>requireCompleteCommercialRows([],null,null)).toThrow();
        expect(()=>requireCompleteCommercialRows([],0,Error('unavailable'))).toThrow();
        expect(requireCompleteCommercialRows([],0,null)).toEqual([]);
        await expect(readScopedOrderRows(dbFor([own,own],2).db,{...ctx,viewAll:true})).rejects.toThrow();
    });
    it('retires the disconnected purchase prototype without deleting data',()=>{
        for(const path of ['front/src/app/(dashboard)/purchases/purchase-orders-actions.ts','front/src/hooks/usePurchaseOrders.ts','front/src/components/supply-chain/PurchaseOrderManager.tsx'])
            expect(existsSync(resolve(repoRoot,path))).toBe(false);
        const source=readFileSync(resolve(repoRoot,'front/src/app/debug/page.tsx'),'utf8');
        expect(source).toContain("redirect('/api/health')");
        expect(source).not.toContain('createAdminClient');
        const distributor=readFileSync(resolve(backRoot,'src/services/DistributorOrderService.ts'),'utf8');
        expect(distributor).toContain('DealService.getDealDetails(userId, dealId, organizationId)');
        expect(distributor).not.toContain("getDealDetails('system'");
    });
});
