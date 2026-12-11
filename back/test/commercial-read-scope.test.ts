import { describe,expect,it,vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCommercialScope,requireCompleteCommercialRows } from '../src/lib/commercial-read-scope';
const ctx={userId:'actor',organizationId:'org'};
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
    it.each([['admin',true],['operacoes',true],['vendedor',false]])('reads current %s scope',(role,viewAll)=>{
        const {db,q}=dbFor({role,status:'active',organization_id:'org'},1);
        return readCommercialScope(db,ctx).then(scope=>{
            expect(scope.viewAll).toBe(viewAll);
            expect(q.eq).toHaveBeenCalledWith('id',ctx.userId);
            expect(q.eq).toHaveBeenCalledWith('organization_id',ctx.organizationId);
        });
    });
    it.each([{role:'manager',status:'active',organization_id:'org'},{role:'support',status:'active',organization_id:'org'},{role:'invented',status:'active',organization_id:'org'},{role:'admin',status:'inactive',organization_id:'org'},{role:'admin',status:'active',organization_id:'other'},null])('rejects untrusted profile %#',async row=>{
        await expect(readCommercialScope(dbFor(row,1).db,ctx)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
    });
    it('rejects truncated and unconfirmed results',()=>{
        expect(()=>requireCompleteCommercialRows([],1,null)).toThrow();
        expect(()=>requireCompleteCommercialRows([],null,null)).toThrow();
        expect(()=>requireCompleteCommercialRows([],0,Error('unavailable'))).toThrow();
        expect(requireCompleteCommercialRows([],0,null)).toEqual([]);
    });
});
