import { createRequire } from 'node:module';
import { SaxesParser } from 'saxes';

export interface InvoiceExtraction {
    number: string;
    date: string;
    total: number;
    issuer: string;
    boletos: { dueDate: string; amount: number }[];
}

export class InvoiceExtractionError extends Error {
    constructor(message = 'Não foi possível identificar todos os dados da nota fiscal. Utilize o XML da NF-e ou um PDF legível.') {
        super(message);
        this.name = 'InvoiceExtractionError';
    }
}

export function validInvoiceDate(value: string): string {
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(value);
    const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    const year = Number(iso?.[1] ?? br?.[3]);
    const month = Number(iso?.[2] ?? br?.[2]);
    const day = Number(iso?.[3] ?? br?.[1]);
    if (!Number.isInteger(year) || year < 1900 || year > 9999 ||
        month < 1 || month > 12 || day < 1 || day > 31) throw new InvoiceExtractionError();
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
        throw new InvoiceExtractionError();
    }
    return String(day).padStart(2,'0') + '/' + String(month).padStart(2,'0') + '/' + year;
}

function amount(value: string, brazilian = false): number {
    const pattern = brazilian ? /^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/ : /^\d+(?:\.\d{1,2})?$/;
    if (!pattern.test(value)) throw new InvoiceExtractionError();
    const parsed = Number(brazilian ? value.replace(/\./g, '').replace(',', '.') : value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > Number.MAX_SAFE_INTEGER / 100) throw new InvoiceExtractionError();
    return parsed;
}

function invoiceNumber(value: string): string {
    if (!/^\d{1,9}$/.test(value) || Number(value) <= 0) throw new InvoiceExtractionError();
    return String(Number(value));
}

/** Every duplicata must carry its due date and value; a partial list is never saved. */
function boleto(due: string, value: string): InvoiceExtraction['boletos'][number] {
    if (!due || !value) throw new InvoiceExtractionError('Parcelas incompletas no XML. Revise o documento antes de importar.');
    const parsed = amount(value);
    if (parsed <= 0) throw new InvoiceExtractionError('Valor de parcela inválido.');
    return { dueDate: validInvoiceDate(due), amount: parsed };
}

/** Read a single well-formed NF-e. This extracts data; it does not verify fiscal signatures. */
export function parseInvoiceXml(xml: string): InvoiceExtraction {
    if (typeof xml !== 'string' || !xml.trim() || xml.length > 25 * 1024 * 1024) throw new InvoiceExtractionError();
    const parser = new SaxesParser({ xmlns: true as const });
    const stack: { name: string; text: string }[] = [];
    const fields = new Map<string, string>();
    const boletos: InvoiceExtraction['boletos'] = [];
    let dup = new Map<string, string>();
    let invoices = 0;
    let root = '';
    const relevant: Record<string, string> = {
        'ide/nNF': 'number', 'ide/dhEmi': 'date', 'ide/dEmi': 'date',
        'emit/xNome': 'issuer', 'total/ICMSTot/vNF': 'total',
    };
    parser.on('doctype', () => { throw new InvoiceExtractionError('XML com DTD não é permitido.'); });
    parser.on('error', () => { throw new InvoiceExtractionError('XML inválido ou incompleto.'); });
    parser.on('opentag', tag => {
        const name = tag.local;
        if (!stack.length) root = name;
        if (name === 'infNFe') {
            if (stack[stack.length - 1]?.name !== 'NFe') throw new InvoiceExtractionError();
            invoices++;
        }
        stack.push({ name, text: '' });
    });
    const collectText = (value: string) => {
        const current = stack[stack.length - 1];
        if (current) current.text += value;
    };
    parser.on('text', collectText);
    parser.on('cdata', collectText);
    parser.on('closetag', () => {
        const index = stack.findIndex(node => node.name === 'infNFe');
        const path = index >= 0 ? stack.slice(index + 1).map(node => node.name).join('/') : '';
        const node = stack.pop();
        if ((path === 'cobr/dup/dVenc' || path === 'cobr/dup/vDup') && node) {
            if (dup.has(node.name)) throw new InvoiceExtractionError('Campos fiscais duplicados no XML.');
            dup.set(node.name, node.text.trim());
        }
        if (path === 'cobr/dup') {
            boletos.push(boleto(dup.get('dVenc') ?? '', dup.get('vDup') ?? ''));
            dup = new Map();
        }
        const key = Object.hasOwn(relevant, path) ? relevant[path] : undefined;
        if (key && node) {
            if (fields.has(key)) throw new InvoiceExtractionError('Campos fiscais duplicados no XML.');
            fields.set(key, node.text.trim());
        }
    });
    try { parser.write(xml).close(); } catch (error) {
        if (error instanceof InvoiceExtractionError) throw error;
        throw new InvoiceExtractionError('XML inválido ou incompleto.');
    }
    if (!['NFe', 'nfeProc'].includes(root) || invoices !== 1) throw new InvoiceExtractionError('Envie o XML de uma única NF-e.');
    const issuer = fields.get('issuer');
    const total = fields.get('total');
    if (!issuer || !total) throw new InvoiceExtractionError();
    return {
        number: invoiceNumber(fields.get('number') || ''),
        date: validInvoiceDate(fields.get('date') || ''),
        total: amount(total),
        issuer,
        boletos,
    };
}

function validAccessKey(key: string): boolean {
    if (!/^\d{44}$/.test(key)) return false;
    let sum = 0;
    for (let index = 42, weight = 2; index >= 0; index--) {
        sum += Number(key[index]) * weight;
        weight = weight === 9 ? 2 : weight + 1;
    }
    const remainder = sum % 11;
    return Number(key[43]) === (remainder < 2 ? 0 : 11 - remainder);
}

/** Conservative extraction from a readable DANFE. Never use a filename, today's date,
 * an arbitrary date, a product subtotal, or an invented invoice number as a fallback. */
export function parseInvoicePdfText(text: string): InvoiceExtraction {
    if (!/\bDANFE\b/i.test(text)) throw new InvoiceExtractionError();
    const access = /CHAVE\s+DE\s+ACESSO([\s\S]{0,180})/i.exec(text)?.[1] || '';
    const key = /(?:\d[ \t\r\n]*){43}\d(?!\d)/.exec(access)?.[0].replace(/\s/g,'') || '';
    if (!validAccessKey(key)) throw new InvoiceExtractionError('Chave de acesso da NF-e não identificada no PDF. Utilize o XML.');
    const dateText = /DATA\s+DE\s+EMISS[ÃA]O[\s\S]{0,100}?(\d{2}\/\d{2}\/\d{4})/i.exec(text)?.[1] || '';
    const totalText = /VALOR\s+TOTAL\s+DA\s+NOTA[\s\S]{0,80}?(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})/i.exec(text)?.[1] || '';
    const cnpj = key.slice(6,20).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    const boletos: InvoiceExtraction['boletos'] = [];
    // Preserve the existing Ingram boleto extraction only when ALL detected
    // blocks have an explicit due date and amount; never save a partial list.
    const blocks = text.split(/PAG[ÁA]VEL EM QUALQUER BANCO AT[ÉE] VENCIMENTO/i).slice(1);
    for (const block of blocks) {
        const dueDate = /^\s*(\d{2}\/\d{2}\/\d{4})/.exec(block)?.[1];
        const value = /109\s*R\$\s*(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})/.exec(block)?.[1];
        if (!dueDate || !value) throw new InvoiceExtractionError('Parcelas incompletas no PDF. Revise o documento antes de importar.');
        const parsed = amount(value, true);
        if (parsed <= 0) throw new InvoiceExtractionError('Valor de parcela inválido.');
        boletos.push({ dueDate: validInvoiceDate(dueDate), amount: parsed });
    }
    return {
        number: invoiceNumber(key.slice(25,34)),
        date: validInvoiceDate(dateText),
        total: amount(totalText, true),
        issuer: 'CNPJ Emitente: ' + cnpj,
        boletos,
    };
}

async function readPdfWithPdfParse(bytes: Buffer): Promise<string> {
    const pdfParse = createRequire(import.meta.url)('pdf-parse') as (input: Buffer) => Promise<{ text: string }>;
    return (await pdfParse(bytes)).text;
}

/** Reads the uploaded bytes as the declared type. Every failure carries the reason shown to the user. */
export async function extractInvoice(
    bytes: Buffer,
    contentType: string,
    readPdfText: (bytes: Buffer) => Promise<string> = readPdfWithPdfParse,
): Promise<InvoiceExtraction> {
    if (contentType !== 'application/pdf') return parseInvoiceXml(bytes.toString('utf8'));
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw new InvoiceExtractionError('PDF inválido.');
    let text: string;
    try {
        text = await readPdfText(bytes);
    } catch {
        throw new InvoiceExtractionError('Não foi possível ler o PDF. Utilize o XML da NF-e.');
    }
    return parseInvoicePdfText(text);
}
