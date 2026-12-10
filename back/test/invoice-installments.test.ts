import { describe, expect, it } from 'vitest';
import { parseInvoiceXml } from '../src/lib/invoice-extraction';

const nfe = (billing: string) => '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe>'
    + '<ide><nNF>123</nNF><dhEmi>2026-11-29T09:10:00-03:00</dhEmi></ide><emit><xNome>Emitente Sintético</xNome></emit>'
    + `<total><ICMSTot><vNF>1000.00</vNF></ICMSTot></total>${billing}</infNFe></NFe></nfeProc>`;
const dup = (number: string, due: string, value: string) => `<dup><nDup>${number}</nDup><dVenc>${due}</dVenc><vDup>${value}</vDup></dup>`;

describe('boletos of the NF-e XML (FR-22)', () => {
    it('reads one boleto per duplicata, in the order of the file', () => {
        const xml = nfe(`<cobr><fat><nFat>123</nFat></fat>${dup('001', '2027-01-15', '333.34')}${dup('002', '2027-02-15', '666.66')}</cobr>`);
        expect(parseInvoiceXml(xml).boletos).toEqual([
            { dueDate: '15/01/2027', amount: 333.34 },
            { dueDate: '15/02/2027', amount: 666.66 },
        ]);
    });

    it('accepts an invoice without billing, with no boletos', () => {
        expect(parseInvoiceXml(nfe('')).boletos).toEqual([]);
    });

    it.each([
        '<cobr><dup><vDup>10.00</vDup></dup></cobr>',
        '<cobr><dup><dVenc>2027-01-15</dVenc></dup></cobr>',
        `<cobr>${dup('001', '2027-02-30', '10.00')}</cobr>`,
        `<cobr>${dup('001', '2027-01-15', '0.00')}</cobr>`,
        '<cobr><dup><dVenc>2027-01-15</dVenc><vDup>1.00</vDup><vDup>2.00</vDup></dup></cobr>',
    ])('never imports a partial list of boletos (%#)', billing => {
        expect(() => parseInvoiceXml(nfe(billing))).toThrow();
    });
});
