import { describe, expect, it, vi } from 'vitest';
import { validateProductMutation, pickCatalogProductFields } from '../src/contracts/product-mutation-validation';
import { createProductService } from '../src/services/ProductService';
import type { Actor } from '../src/db/actor';
const id='11111111-1111-4111-8111-111111111111',org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const valid={name:'Produto',brand:'Marca',category:'Hardware',sku:'QA-CAT-001'};
describe('catalog form and server permission boundary',()=>{
    it.each(['id','organization_id','price','cost','created_at','pricing_model','duration','role'])('rejects forged field %s',key=>{
        expect(validateProductMutation({...valid,[key]:'forged'},false)).toBeNull();
        expect(validateProductMutation({...valid,[key]:'forged'},true)).toBeNull();
    });
    it('allows only actual catalog form fields and preserves explicit false',()=>{
        expect(validateProductMutation({...valid,show_sku_on_proposal:false},true)).toMatchObject({...valid,show_sku_on_proposal:false});
        expect(validateProductMutation({...valid,sku:'  '},true)).toBeNull();
        expect(validateProductMutation({...valid,brand:''},true)).toBeNull();
        expect(validateProductMutation({name:42},false)).toBeNull();
        expect(validateProductMutation({},false)).toBeNull();
        expect(pickCatalogProductFields({...valid,id,organization_id:org,price:500} as unknown as Parameters<typeof pickCatalogProductFields>[0])).toEqual(valid);
    });
    it.each(['vendedor','operacoes','manager','support'])('rejects every catalog write for %s',async role=>{
        const run = vi.fn();
        const service = createProductService({ runWithActor: run });
        const actor = { userId: id, organizationId: org, role } as unknown as Actor;
        for (const call of [() => service.create(actor, valid), () => service.update(actor, id, valid), () => service.remove(actor, id), () => service.duplicate(actor, id)])
            await expect(call()).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(run).not.toHaveBeenCalled();
    });
});
