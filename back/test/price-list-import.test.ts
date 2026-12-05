import {describe,it,expect} from 'vitest';
import {parseUnitCost,parsePriceListCsv,mapPriceListRows,validatePriceListInput,validRequestId} from '../src/contracts/price-list-import';
const row={sku:'00042',name:'Server',category:'Hardware',amount:'1234.5600'};
const input={name:'Supplier 1',manufacturer:'Vendor',fileName:'list.csv',currency:'USD',allowNew:false,rows:[row]};
describe('strict supplier import',()=>{
 it('preserves decimal text with explicit locale',()=>{
    expect(parseUnitCost('1.234,5600','pt-BR')).toBe('1234.5600');
    expect(parseUnitCost('1,234.5600','en-US')).toBe('1234.5600');
    expect(parseUnitCost('0,0001','pt-BR')).toBe('0.0001');
    expect(parseUnitCost(1234.56,'pt-BR')).toBe('1234.56');
 });
 it.each(['','zero','1,2,3','12abc','-12','0','0,0000','NaN','Infinity','R$ 12','1.23,45','1,12345'])('rejects malformed or zero amount %s',v=>expect(parseUnitCost(v,'pt-BR')).toBeNull());
 it('rejects nonfinite and out-of-range numeric cells',()=>{
    for(const v of [NaN,Infinity,0,-1,10000000000,0.00001])expect(parseUnitCost(v,'en-US')).toBeNull();
 });
 it('parses CSV quoted separators, escaping and leading zeros',()=>{
    expect(parsePriceListCsv('\uFEFFSKU;Name;Category;Cost\r\n00042;"Server; rack ""A""";Hardware;12,50\r\n',';')).toEqual([['SKU','Name','Category','Cost'],['00042','Server; rack "A"','Hardware','12,50']]);
    expect(parsePriceListCsv('A,"B\nC",D',',')).toEqual([['A','B\nC','D']]);
    expect(()=>parsePriceListCsv('A;"B',';')).toThrow();
    expect(()=>parsePriceListCsv('A;"B"C',';')).toThrow();
 });
 it('requires distinct columns, text SKU and all valid rows',()=>{
    const mapping={sku:0,name:1,category:2,amount:3};
    const data=[['sku','name','category','cost'],['00042','Server','Hardware','12,50'],['00042','Other','Hardware','13'],[42,'Numeric SKU','Hardware','10'],['bad','Bad','Hardware','oops']];
    const mapped=mapPriceListRows(data,0,mapping,'pt-BR');expect(mapped.rows).toEqual([{...row,amount:'12.50'}]);expect(mapped.errors).toHaveLength(3);
    expect(mapPriceListRows(data,0,{...mapping,amount:0},'pt-BR').errors).toHaveLength(1);
 });
 it('rejects forged fields, duplicate SKU, missing currency and invalid data before server RPC',()=>{
    expect(validatePriceListInput(input)).toEqual(input);
    for(const value of [{...input,organization_id:'foreign'},{...input,currency:'EUR'},{...input,rows:[row,{...row,sku:'00042'}]},{...input,rows:[{...row,amount:'0'}]},{...input,rows:[{...row,price:9}]},{...input,rows:[]},{...input,rows:Array(501).fill(row)}])expect(validatePriceListInput(value)).toBeNull();
    expect(validRequestId('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(validRequestId('bad')).toBe(false);
 });
});

describe('optional supplier costs',()=>{
    const catalog={...input,currency:null,rows:[{...row,amount:null}]};
    it('requires no currency or cost for catalog only',()=>{
        expect(validatePriceListInput(catalog)).toEqual(catalog);
        expect(validatePriceListInput({...catalog,currency:'USD'})).toBeNull();
        expect(validatePriceListInput({...input,currency:null})).toBeNull();
    });
    it('accepts a mixed list and preserves null without converting zero or invalid strings',()=>{
        const mixed={...input,rows:[row,{...row,sku:'00043',amount:null}]};
        expect(validatePriceListInput(mixed)).toEqual(mixed);
        for(const amount of ['',0,'0','abc'])expect(validatePriceListInput({...mixed,rows:[row,{...row,sku:'00043',amount}]})).toBeNull();
    });
    it('maps three columns without a cost or locale in catalog mode',()=>{
        const table=[['SKU','Nome','Categoria'],['001','Produto','Hardware']];
        const mapping={sku:0,name:1,category:2,amount:-1};
        expect(mapPriceListRows(table,0,mapping,null)).toEqual({rows:[{sku:'001',name:'Produto',category:'Hardware',amount:null}],errors:[]});
        expect(mapPriceListRows(table,0,{...mapping,amount:2},null).errors).toHaveLength(1);
    });
    it('allows blank and omitted cells only, rejects malformed costs',()=>{
        const table=[['SKU','Nome','Categoria','Custo'],['001','A','Hardware','12,50'],['002','B','Hardware',' '],['003','C','Hardware'],['004','D','Hardware','abc'],['005','E','Hardware','0']];
        const mapped=mapPriceListRows(table,0,{sku:0,name:1,category:2,amount:3},'pt-BR');
        expect(mapped.rows.map(row=>row.amount)).toEqual(['12.50',null,null]);
        expect(mapped.errors).toHaveLength(2);
    });
    it('requires explicit catalog mode for a completely blank cost column',()=>{
        const mapped=mapPriceListRows([['SKU','Nome','Categoria','Custo'],['001','A','Hardware','']],0,{sku:0,name:1,category:2,amount:3},'pt-BR');
        expect(mapped.rows[0].amount).toBeNull();
        expect(mapped.errors).toHaveLength(1);
    });
});
