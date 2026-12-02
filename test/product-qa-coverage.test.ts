import {describe,it,expect} from 'vitest';
import {evaluateProductCoverage,requiredProductJourneys} from '../scripts/lib/product-qa-coverage.mjs';

const passed=()=>requiredProductJourneys.map(name=>({name,status:'passed'}));
describe('product QA completion contract',()=>{
    it('accepts the complete 49 named journeys, regardless of order',()=>{
        expect(requiredProductJourneys).toHaveLength(49);
        expect(new Set(requiredProductJourneys).size).toBe(49);
        expect(evaluateProductCoverage(passed().reverse())).toMatchObject({pass:true,expected:49,actual:49});
    });
    it('rejects the former 39-count subset',()=>{
        const report=evaluateProductCoverage(passed().slice(0,39));
        expect(report.pass).toBe(false);
        expect(report.missing).toHaveLength(10);
    });
    it('rejects a missing journey hidden behind a duplicate',()=>{
        const rows=passed();rows[0]=rows[1];
        expect(evaluateProductCoverage(rows)).toMatchObject({pass:false,actual:49,missing:[requiredProductJourneys[0]],duplicate:[requiredProductJourneys[1]]});
    });
    it('rejects unexpected names even when count is correct',()=>{
        const rows=passed();rows[0]={name:'unexpected-test',status:'passed'};
        expect(evaluateProductCoverage(rows)).toMatchObject({pass:false,missing:[requiredProductJourneys[0]],unexpected:['unexpected-test']});
    });
    it('rejects failed or unconfirmed status',()=>{
        const rows=passed();rows[0].status='failed';rows[1].status='skipped';
        expect(evaluateProductCoverage(rows)).toMatchObject({pass:false,nonPassed:[requiredProductJourneys[0],requiredProductJourneys[1]]});
    });
});
