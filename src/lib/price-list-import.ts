/** Supplier unit costs are references with explicit currency, never sale prices. */
export const PRICE_LIST_LIMIT = 500;
export type PriceListCurrency = 'BRL' | 'USD';
export type NumberLocale = 'pt-BR' | 'en-US';
export type PriceListRow = { sku: string; name: string; category: string; amount: string | null };
export type PriceListInput = { name: string; manufacturer: string; fileName: string; currency: PriceListCurrency | null; allowNew: boolean; rows: PriceListRow[] };
export type PriceListPreviewRow = PriceListRow & { product_id: string | null; catalog_name: string | null; disposition: 'existing' | 'create' };
export type PriceListSummary = { id: string; name: string; manufacturer: string; file_name: string; currency: PriceListCurrency | null; uploaded_at: string; total_products: number; created_products: number };
export type PriceListItem = { sku: string; name: string; category: string; amount: string | number | null; product_id: string | null; disposition: 'existing' | 'create' };
export type ColumnSelection = { sku: number; name: number; category: number; amount: number };

const bounded = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max && value === value.trim() && !!value && !/[\u0000-\u001f\u007f]/.test(value);
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const exactKeys = (x: Record<string, unknown>, keys: string[]) => Object.keys(x).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(x,k));
const amountPattern = /^(?:0|[1-9]\d{0,9})(?:\.\d{1,4})?$/;
export const validAmount = (x: unknown): x is string => typeof x === 'string' && amountPattern.test(x) && /[1-9]/.test(x);
export const validRequestId = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);

export function validatePriceListInput(x: unknown): PriceListInput | null {
    if (!record(x) || !exactKeys(x,['name','manufacturer','fileName','currency','allowNew','rows']) ||
        !bounded(x.name,120) || !bounded(x.manufacturer,200) || !bounded(x.fileName,255) ||
        (x.currency !== null && x.currency !== 'BRL' && x.currency !== 'USD') || typeof x.allowNew !== 'boolean' ||
        !Array.isArray(x.rows) || x.rows.length < 1 || x.rows.length > PRICE_LIST_LIMIT) return null;
    const seen = new Set<string>();
    for (const row of x.rows) {
        if (!record(row) || !exactKeys(row,['sku','name','category','amount']) || !bounded(row.sku,300) ||
            !bounded(row.name,500) || !bounded(row.category,200) || (row.amount !== null && !validAmount(row.amount))) return null;
        const key = row.sku.toLowerCase();
        if (seen.has(key)) return null;
        seen.add(key);
    }
    // Null currency denotes a catalog-only batch; priced batches can include blank rows.
    const hasCosts = x.rows.some(row => row.amount !== null);
    if (hasCosts !== (x.currency !== null)) return null;
    // Keep comfortably below the Next.js server action body limit, including preview.
    if (new TextEncoder().encode(JSON.stringify(x)).length > 200000) return null;
    return x as PriceListInput;
}

/** Exact decimal representation: no parseFloat fallback, inferred separators or rounding. */
export function parseUnitCost(value: unknown, locale: NumberLocale): string | null {
    if (locale !== 'pt-BR' && locale !== 'en-US') return null;
    if (typeof value === 'number') {
        const canonical = String(value);
        return Number.isFinite(value) && validAmount(canonical) ? canonical : null;
    }
    if (typeof value !== 'string') return null;
    const v = value.trim();
    const pattern = locale === 'pt-BR'
        ? /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,4})?$/
        : /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,4})?$/;
    if (!pattern.test(v)) return null;
    const canonical = (locale === 'pt-BR' ? v.replace(/\./g,'').replace(',','.') : v.replace(/,/g,'' )).replace(/^0+(?=\d)/,'');
    return validAmount(canonical) ? canonical : null;
}

/** Strict quoted CSV, preserving leading zeros and quoted delimiters/newlines. */
export function parsePriceListCsv(text: string, delimiter: ',' | ';'): string[][] {
    if (delimiter !== ',' && delimiter !== ';') throw Error('Separador inválido.');
    text = text.replace(/^\uFEFF/,'');
    const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false; let closed = false;
    const field = () => { row.push(cell); cell = ''; closed = false; if(row.length > 100) throw Error('Máximo de 100 colunas.'); };
    const line = () => { field(); rows.push(row); row = []; if(rows.length > PRICE_LIST_LIMIT + 21) throw Error('Máximo de 500 itens por importação.'); };
    for(let i=0;i<text.length;i++) {
        const ch=text[i];
        if(quoted){ if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=ch; continue; }
        if(ch===delimiter){field();continue;}
        if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;line();continue;}
        if(closed) throw Error('CSV inválido após aspas.');
        if(ch==='"'){if(cell)throw Error('Aspas inválidas no CSV.');quoted=true;continue;}
        cell+=ch;
    }
    if(quoted)throw Error('CSV com aspas não encerradas.');
    if(cell||row.length||closed)line();
    return rows;
}

export function mapPriceListRows(table: unknown[][], header: number, columns: ColumnSelection, locale: NumberLocale | null) {
    const catalogOnly = locale === null;
    const keys = [columns.sku, columns.name, columns.category, ...(catalogOnly ? [] : [columns.amount])];
    const errors: string[] = []; const rows: PriceListRow[] = []; const seen = new Set<string>();
    if (!Number.isInteger(header) || header < 0 || header > 19 || !Array.isArray(table[header]) || keys.some(i=>!Number.isInteger(i)||i<0||i>=table[header].length) || new Set(keys).size!==keys.length || (catalogOnly && columns.amount!==-1))
        return {rows,errors:['Selecione '+(catalogOnly?'três':'quatro')+' colunas distintas e uma linha de cabeçalho válida.']};
    for(let i=header+1;i<table.length;i++){
        const source=table[i];
        if(!source.some(v=>v!==null&&v!==undefined&&String(v).trim()!==''))continue;
        const values=[source[columns.sku],source[columns.name],source[columns.category]];
        const [sku,name,category]=values.map(v=>typeof v==='string'?v.trim():null);
        const rawCost=source[columns.amount];
        const absent=catalogOnly||rawCost===null||rawCost===undefined||(typeof rawCost==='string'&&rawCost.trim()==='');
        const amount=absent?null:parseUnitCost(rawCost,locale!);
        if(!bounded(sku,300)||!bounded(name,500)||!bounded(category,200)){errors.push('Linha '+(i+1)+': SKU textual, nome e categoria são obrigatórios.');continue;}
        if(!absent&&!amount){errors.push('Linha '+(i+1)+': custo inválido. Informe um valor positivo ou deixe a célula vazia.');continue;}
        if(seen.has(sku.toLowerCase())){errors.push('Linha '+(i+1)+': SKU duplicado na planilha.');continue;}
        seen.add(sku.toLowerCase());rows.push({sku,name,category,amount});
    }
    if(!rows.length)errors.push('Nenhum item válido.');
    if(!catalogOnly&&rows.length&&!rows.some(row=>row.amount!==null))errors.push('Nenhum custo informado. Selecione Apenas cadastro de produtos.');
    if(rows.length>PRICE_LIST_LIMIT)errors.push('Máximo de 500 itens por importação.');
    return {rows,errors};
}
