import {describe,it,expect} from 'vitest';
import {assembleSupplierCostReferences} from '../src/contracts/supplier-cost-references';
const b=(id:string,currency:'USD'|'BRL'='USD')=>({id,organization_id:'org',name:'Tabela '+id,manufacturer:'Fornecedor',currency,uploaded_at:'2026-12-01T12:00:00Z'});
const i=(batch_id:string,amount:string|null='12.50')=>({batch_id,organization_id:'org',product_id:'product',amount});
describe('read-only supplier cost references',()=>{
    it('preserves explicit currencies and prior quoted values despite later missing costs',()=>{
        const result=assembleSupplierCostReferences('org','product',[b('new'),b('brl','BRL'),b('usd')],[i('new',null),i('brl','50.25'),i('usd','12.5000')]);
        expect(result.matched).toBe(2);
        expect(result.references.map(v=>[v.batchId,v.currency,v.amount])).toEqual([['brl','BRL','50.25'],['usd','USD','12.5000']]);
    });
    it('returns no monetary references for missing-only rows',()=>{
        expect(assembleSupplierCostReferences('org','product',[b('new')],[i('new',null)])).toEqual({references:[],matched:0});
    });
    it('fails closed for a foreign product, foreign tenant or unknown batch',()=>{
        for(const row of [{...i('new'),product_id:'foreign'},{...i('new'),organization_id:'foreign'},i('unknown')])
            expect(()=>assembleSupplierCostReferences('org','product',[b('new')],[row])).toThrow();
        expect(()=>assembleSupplierCostReferences('org','product',[{...b('new'),organization_id:'foreign'}],[])).toThrow();
    });
    it('rejects malformed references and duplicate priced matches',()=>{
        for(const value of ['0','-1','NaN','1.23456',''])
            expect(()=>assembleSupplierCostReferences('org','product',[b('new')],[i('new',value)])).toThrow();
        expect(()=>assembleSupplierCostReferences('org','product',[b('new')],[i('new'),i('new')])).toThrow();
        expect(()=>assembleSupplierCostReferences('org','product',[{...b('new'),currency:null}],[i('new')])).toThrow();
    });
    it('reports match count separately from the five displayed records',()=>{
        const batches=Array.from({length:7},(_,j)=>b(String(j)));
        const result=assembleSupplierCostReferences('org','product',batches,batches.map(batch=>i(batch.id)));
        expect(result.matched).toBe(7);expect(result.references).toHaveLength(5);
    });
});
