import {beforeEach,describe,expect,it,vi} from 'vitest';
import ExcelJS from 'exceljs';
const mocks=vi.hoisted(()=>({deal:vi.fn(),settings:vi.fn()}));
vi.mock('../src/services/DealService',()=>({DealService:{getDealDetails:mocks.deal}}));
vi.mock('../src/services/SettingsService',()=>({SettingsService:{getOrgSettings:mocks.settings}}));
import { DistributorOrderService,validateDistributorProducts } from '../src/services/DistributorOrderService';
const actor='11111111-1111-4111-8111-111111111111',org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',deal='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const product={sku:'QA-001',quantity:2,unitPrice:123.45};
describe('actual distributor workbook contract',()=>{
    beforeEach(()=>{
        vi.resetAllMocks();
        mocks.deal.mockResolvedValue({id:deal,account:{name:'Empresa QA'},deal_products:[{sku:'QA-001',quantity:2,unit_price:123.45}]});
        mocks.settings.mockResolvedValue({name:'Revenda QA'});
    });
    it('uses the real authenticated actor and reads the produced XLSX',async()=>{
        const result=await DistributorOrderService.generateIngramHWOrder(actor,deal,org);
        expect(mocks.deal).toHaveBeenCalledWith(actor,deal,org);
        const workbook=new ExcelJS.Workbook();
        await workbook.xlsx.load(result.buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
        const sheet=workbook.getWorksheet('Pedido HW')!;
        expect(result.fileName).toMatch(/^Pedido_Ingram_.*\.xlsx$/);
        expect(sheet.getCell('B9').value).toBe('Revenda QA');
        expect(sheet.getCell('B14').value).toBe('Empresa QA');
        expect(sheet.getCell('B39').value).toBe('QA-001');
        expect(sheet.getCell('C39').value).toBe(2);
        expect(sheet.getCell('D39').value).toBe(123.45);
        expect(sheet.getCell('E39').value).toBeCloseTo(246.9);
    });
    it('does not access settings or create a workbook for an inaccessible deal',async()=>{
        mocks.deal.mockResolvedValue(null);
        await expect(DistributorOrderService.generateIngramHWOrder(actor,deal,org)).rejects.toThrow();
        expect(mocks.settings).not.toHaveBeenCalled();
    });
    it.each([[],Array(9).fill(product),[{...product,quantity:0}],[{...product,quantity:null}],[{...product,unitPrice:null}],[{...product,unitPrice:-1}],[{...product,unitPrice:Infinity}],[{...product,sku:' '}],[{...product,unitPrice:''}]].map(rows=>({rows})))('rejects partial/invalid orders %#',({rows})=>{
        expect(()=>validateDistributorProducts(rows)).toThrow();
    });
    it('accepts exactly eight items and preserves a confirmed zero price',()=>{
        expect(validateDistributorProducts(Array(8).fill({...product,unitPrice:0}))).toHaveLength(8);
        expect(validateDistributorProducts([{...product,unitPrice:0}])[0].unitPrice).toBe(0);
    });
});
