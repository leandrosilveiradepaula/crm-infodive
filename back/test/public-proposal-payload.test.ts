import { describe, expect, it } from 'vitest';
import { publicProposalContent, publicProposalProducts } from '../src/lib/public-proposal-payload';
describe('public proposal projection',()=>{
    it('retains public currency, price and hierarchy without internal cost or margin',()=>{
        const p={id:'item',name:'Hardware',unit_price:100,quantity:2,exchange_rate:null,present_in_usd:true,is_usd:true,parent_id:'parent',
            cost:75,margin:25,usd_cost:15,organization_id:'private',notes:'internal',external_id:'internal'};
        expect(publicProposalProducts([p])).toEqual([{id:'item',name:'Hardware',unit_price:100,quantity:2,
            exchange_rate:null,present_in_usd:true,is_usd:true,parent_id:'parent'}]);
    });
    it('does not return embedded raw products, probability or billing overrides',()=>{
        expect(publicProposalContent({activeSections:['cover'],products:[{cost:1}],dealProbability:20,
            config:{template:'executivo',clientLogo:'logo',billingOverrides:{a:1}}}))
            .toEqual({activeSections:['cover'],config:{template:'executivo',clientLogo:'logo'}});
    });
    it('handles malformed legacy values',()=>{
        expect(publicProposalProducts(null)).toEqual([]);
        expect(publicProposalContent(null)).toBeNull();
    });
});
