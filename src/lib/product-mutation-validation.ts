import type { Product } from '../types/product';
import { normalizeCasing } from './string-utils';

const fields = ['name','category','subcategory','brand','description','sku','icon','show_sku_on_proposal'] as const;
type CatalogFields = Pick<Product, typeof fields[number]>;
const limits = {name:500,category:200,subcategory:200,brand:200,description:20000,sku:300,icon:100} as const;

/** Only editable fields travel back from a catalog form. Identity, tenant,
 * historic costs and prices are never accepted from a product editor. */
export function pickCatalogProductFields(product: Partial<Product>): Partial<CatalogFields> {
    return Object.fromEntries(fields.filter(field=>product[field]!==undefined).map(field=>[field,product[field]]));
}

export function validateProductMutation(value: unknown, create: boolean): Partial<CatalogFields> | null {
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const input=value as Record<string,unknown>;
    if(Object.keys(input).some(key=>!fields.includes(key as typeof fields[number])))return null;
    const payload:Record<string,string|boolean|null>={};
    for(const key of fields){
        const raw=input[key];
        if(raw===undefined)continue;
        if(key==='show_sku_on_proposal'){
            if(typeof raw!=='boolean')return null;
            payload[key]=raw;continue;
        }
        if(raw===null&&['subcategory','description','icon'].includes(key)){
            payload[key]=null;continue;
        }
        if(typeof raw!=='string'||raw.length>limits[key])return null;
        if(['name','category','brand','sku'].includes(key)&&!raw.trim())return null;
        payload[key]=['name','category','subcategory','brand'].includes(key)?normalizeCasing(raw,'name'):raw.trim();
    }
    if(create){
        if(!payload.name||!payload.brand||!payload.sku)return null;
        payload.category??='Hardware';
        payload.icon??='Server';
        payload.show_sku_on_proposal??=true;
    }
    return Object.keys(payload).length?payload as Partial<CatalogFields>:null;
}
