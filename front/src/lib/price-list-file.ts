import { parsePriceListCsv, PRICE_LIST_LIMIT } from '@crm/back/contracts/price-list-import';

/** Only read the first worksheet and never accept formula/cached formula values. */
export async function readPriceListFile(file: File, delimiter: ',' | ';'): Promise<unknown[][]> {
    if(!file.size || file.size>5*1024*1024)throw Error('Selecione um arquivo de até 5 MB.');
    if(/\.csv$/i.test(file.name))return parsePriceListCsv(await file.text(),delimiter);
    if(!/\.xlsx$/i.test(file.name))throw Error('Use um arquivo XLSX ou CSV.');
    const {Workbook}=await import('exceljs');
    const workbook=new Workbook();
    await workbook.xlsx.load(await file.arrayBuffer() as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet=workbook.worksheets[0];
    if(!sheet||sheet.rowCount>PRICE_LIST_LIMIT+21||sheet.columnCount>100)throw Error('A primeira aba deve conter até 500 itens, 20 linhas iniciais e 100 colunas.');
    const rows:unknown[][]=[];
    for(let r=1;r<=sheet.rowCount;r++){
        const values:unknown[]=[];
        for(let c=1;c<=sheet.columnCount;c++){
            const value=sheet.getCell(r,c).value;
            if(value!==null&&value!==undefined&&typeof value!=='string'&&typeof value!=='number')throw Error('Linha '+r+': use valores simples, sem fórmulas ou objetos.');
            values.push(value);
        }
        rows.push(values);
    }
    return rows;
}
