import { beforeEach, describe, expect, it, vi } from 'vitest';
import { validateProductMutation, pickCatalogProductFields } from '../src/contracts/product-mutation-validation';
import { roleAllowsPermission } from '../src/contracts/permission-matrix';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const repoRoot = resolve(__dirname, '../..');
const m=vi.hoisted(()=>({permission:vi.fn(),session:vi.fn(),products:{createProduct:vi.fn(),updateProduct:vi.fn(),deleteProduct:vi.fn(),duplicateProduct:vi.fn(),getProducts:vi.fn()}}));
vi.mock('../src/lib/server-authorization',()=>({requirePermission:m.permission}));
vi.mock('../src/lib/auth-server',()=>({requireSessionContext:m.session}));
vi.mock('../src/services/ProductService',()=>({ProductService:m.products}));
vi.mock('../src/services/AccountService',()=>({AccountService:{getManufacturers:vi.fn()}}));
import * as actions from '../src/api/products';
const id='11111111-1111-4111-8111-111111111111',org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const valid={name:'Produto',brand:'Marca',category:'Hardware',sku:'QA-CAT-001'};
describe('catalog form and server permission boundary',()=>{
    beforeEach(()=>vi.resetAllMocks());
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
    it.each(['admin','manager','vendedor','support'])('uses the current catalog matrix for direct actions: %s',async role=>{
        m.permission.mockImplementation(async permission=>{
            if(!roleAllowsPermission(role,permission))throw Error('Forbidden');
            return {userId:id,organizationId:org};
        });
        for(const [permission,call,service] of [
            ['products:create',()=>actions.createProduct(valid),m.products.createProduct],
            ['products:edit',()=>actions.updateProduct(id,valid),m.products.updateProduct],
            ['products:delete',()=>actions.deleteProduct(id),m.products.deleteProduct],
            ['products:create',()=>actions.duplicateProduct(id),m.products.duplicateProduct],
        ] as const){
            service.mockResolvedValue({success:true});
            const allowed=roleAllowsPermission(role,permission);
            if(allowed)expect(await call()).toMatchObject({success:true});
            else await expect(call()).rejects.toThrow('Forbidden');
            expect(m.permission).toHaveBeenLastCalledWith(permission);
            expect(service).toHaveBeenCalledTimes(allowed?1:0);
        }
        expect(m.session).not.toHaveBeenCalled();
    });
    it('removes disconnected and fabricated features, not their real replacements',()=>{
        for(const path of ['back/src/services/distributorConnect.ts','front/src/services/distributorConnect.ts','front/src/data/mockAiData.ts','front/src/data/automations/defaultAutomations.ts','front/src/data/automations/automationOptions.tsx','front/src/components/automations/AutomationBuilder.tsx'])expect(existsSync(resolve(repoRoot,path))).toBe(false);
        expect(readFileSync(resolve(repoRoot,'front/src/components/pipeline/ProductSearch.tsx'),'utf8')).toContain('Disponibilidade e prazo: confirme com o distribuidor.');
        expect(readFileSync(resolve(repoRoot,'front/src/hooks/useProducts.ts'),'utf8')).not.toContain('_cachedProducts');
    });
});
