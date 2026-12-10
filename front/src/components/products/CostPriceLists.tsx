'use client';

import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FileSpreadsheet, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { usePermissions } from '@/hooks/usePermissions';
import { useAuth } from '@/hooks/useAuth';
import { getPriceLists, getPriceListItems, previewPriceListAction, confirmPriceListAction } from '@/api-clients/price-lists';
import { mapPriceListRows, validatePriceListInput, type ColumnSelection, type NumberLocale, type PriceListCurrency, type PriceListInput, type PriceListItem, type PriceListPreviewRow, type PriceListSummary } from '@crm/back/contracts/price-list-import';
import { readPriceListFile } from '@/lib/price-list-file';

const emptyMapping: ColumnSelection={sku:-1,name:-1,category:-1,amount:-1};
const fields=[['sku','SKU / Part Number'],['name','Nome do produto'],['category','Categoria'],['amount','Custo unitário']] as const;
function PriceListField({label,value}:{label:string;value:string|number}) {
    return <div className="min-w-0 space-y-0.5">
        <dt className="ds-type-label text-muted-foreground">{label}</dt>
        <dd className="ds-type-body text-foreground [overflow-wrap:anywhere]">{value}</dd>
    </div>;
}
const cellWrap="whitespace-normal [overflow-wrap:anywhere]";
const displayCost=(currency:PriceListCurrency|null,amount:PriceListItem['amount'])=>amount===null?'Não informado':currency+' '+String(amount);
function ItemsTable({items,currency}:{items:PriceListItem[]|PriceListPreviewRow[];currency:PriceListCurrency|null}) {
    return <>
        <ul data-slot="price-list-mobile-records" aria-label="Itens da tabela de preço" role="list" className="divide-y divide-border xl:hidden">
            {items.map(item=><li key={item.sku} className="min-w-0 space-y-2 py-3">
                <p className="ds-type-emphasis text-foreground [overflow-wrap:anywhere]">{item.name}</p>
                <dl className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    <PriceListField label="SKU" value={item.sku}/>
                    <PriceListField label="Categoria" value={item.category}/>
                    <PriceListField label="Custo de referência" value={displayCost(currency,item.amount)}/>
                    <PriceListField label="Ação" value={item.disposition==='create'?'Novo produto':'SKU existente'}/>
                </dl>
            </li>)}
        </ul>
        <div data-slot="price-list-desktop-table" className="hidden min-w-0 xl:block">
            <Table aria-label="Itens da tabela de preço" className="table-fixed">
                <TableHeader><TableRow>{['SKU','Produto','Categoria','Custo de referência','Ação'].map(title=><TableHead className={cellWrap} key={title}>{title}</TableHead>)}</TableRow></TableHeader>
                <TableBody>{items.map(item=><TableRow key={item.sku}>
                    <TableCell className={cellWrap}>{item.sku}</TableCell>
                    <TableCell className={cellWrap}>{item.name}</TableCell>
                    <TableCell className={cellWrap}>{item.category}</TableCell>
                    <TableCell className={cellWrap}>{displayCost(currency,item.amount)}</TableCell>
                    <TableCell className={cellWrap}>{item.disposition==='create'?'Novo produto':'SKU existente'}</TableCell>
                </TableRow>)}</TableBody>
            </Table>
        </div>
    </>;
}
function HistoryRecords({history,onDetails}:{history:PriceListSummary[];onDetails:(batch:PriceListSummary)=>void}) {
    const date=(batch:PriceListSummary)=>new Date(batch.uploaded_at).toLocaleDateString('pt-BR');
    return <>
        <ul data-slot="price-list-mobile-records" aria-label="Histórico de tabelas de preço" role="list" className="divide-y divide-border xl:hidden">
            {history.map(batch=><li key={batch.id} className="min-w-0 space-y-2 py-3">
                <p className="ds-type-emphasis text-foreground [overflow-wrap:anywhere]">{batch.name}</p>
                <dl className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                    <PriceListField label="Fabricante" value={batch.manufacturer}/>
                    <PriceListField label="Tipo / moeda" value={batch.currency??"Apenas cadastro"}/>
                    <PriceListField label="Itens" value={batch.total_products}/>
                    <PriceListField label="Criados" value={batch.created_products}/>
                    <PriceListField label="Importação" value={date(batch)}/>
                </dl>
                <div className="flex justify-end"><RowActionsMenu label={'Ações da tabela '+batch.name} actions={[{label:'Ver itens',ariaLabel:'Ver itens '+batch.name,onAction:()=>onDetails(batch)}]}/></div>
            </li>)}
        </ul>
        <div data-slot="price-list-desktop-table" className="hidden min-w-0 xl:block">
            <Table aria-label="Histórico de tabelas de preço" className="table-fixed">
                <TableHeader><TableRow>{['Tabela','Fabricante','Tipo / moeda','Itens','Criados','Importação','Ações'].map(v=><TableHead className={cellWrap} key={v}>{v}</TableHead>)}</TableRow></TableHeader>
                <TableBody>{history.map(batch=><TableRow key={batch.id}>
                    <TableCell className={cellWrap}>{batch.name}</TableCell>
                    <TableCell className={cellWrap}>{batch.manufacturer}</TableCell>
                    <TableCell className={cellWrap}>{batch.currency??"Apenas cadastro"}</TableCell>
                    <TableCell className={cellWrap}>{batch.total_products}</TableCell>
                    <TableCell className={cellWrap}>{batch.created_products}</TableCell>
                    <TableCell className={cellWrap}>{date(batch)}</TableCell>
                    <TableCell className={cellWrap+' text-right'}><RowActionsMenu label={'Ações da tabela '+batch.name} actions={[{label:'Ver itens',ariaLabel:'Ver itens '+batch.name,onAction:()=>onDetails(batch)}]}/></TableCell>
                </TableRow>)}</TableBody>
            </Table>
        </div>
    </>;
}

export function CostPriceLists({ onImported }: { onImported?: () => void } = {}) {
    const {can}=usePermissions(); const {loading:authLoading,profile}=useAuth();
    const permitted=can('products:edit'), canRead=can('costs:read'), canCreate=can('products:create');
    const [history,setHistory]=useState<PriceListSummary[]>([]); const [total,setTotal]=useState(0);
    const [loading,setLoading]=useState(true); const [readError,setReadError]=useState('');
    const [opened,setOpened]=useState(false); const [busy,setBusy]=useState(false); const lock=useRef(false);
    const [file,setFile]=useState<File|null>(null); const [table,setTable]=useState<unknown[][]>([]);
    const [header,setHeader]=useState(0); const [mapping,setMapping]=useState<ColumnSelection>(emptyMapping);
    const [delimiter,setDelimiter]=useState<','|';'>(';');
    const [numberLocale,setNumberLocale]=useState<NumberLocale|''>('');
    const [catalogOnly,setCatalogOnly]=useState(false);
    const [currency,setCurrency]=useState<PriceListCurrency|''>('');
    const [name,setName]=useState(''); const [manufacturer,setManufacturer]=useState(''); const [allowNew,setAllowNew]=useState(false);
    const [errors,setErrors]=useState<string[]>([]); const [status,setStatus]=useState('');
    const [preview,setPreview]=useState<{input:PriceListInput;rows:PriceListPreviewRow[];requestId:string}|null>(null);
    const [details,setDetails]=useState<{batch:PriceListSummary;items:PriceListItem[]}|null>(null);
    const [detailError,setDetailError]=useState(''); const [detailBusy,setDetailBusy]=useState(false);
    const errorRef=useRef<HTMLDivElement>(null); const detailSeq=useRef(0); const listSeq=useRef(0);
    useEffect(()=>{if(errors.length)errorRef.current?.focus();},[errors]);
    const reload=useCallback(async()=>{
        const seq=++listSeq.current;setLoading(true);setReadError('');setHistory([]);setTotal(0);setDetails(null);setDetailBusy(false);setDetailError('');detailSeq.current++;
        try{const response=await getPriceLists();if(!response.success)throw Error(response.error);if(seq===listSeq.current){setHistory(response.data);setTotal(response.total);}}
        catch{if(seq===listSeq.current)setReadError('Não foi possível consultar o histórico. Tente novamente.');}finally{if(seq===listSeq.current)setLoading(false);}
    },[]);
    useEffect(()=>{if(!authLoading&&canRead)void reload(); else {listSeq.current++;detailSeq.current++;setHistory([]);setDetails(null);}},[authLoading,canRead,profile?.organization_id,reload]);
    const perform=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setErrors([]);try{await fn();}catch{setErrors(['Não foi possível concluir a operação. Verifique o arquivo ou consulte o histórico antes de tentar novamente.']);}finally{lock.current=false;setBusy(false);}};
    const readFile=()=>perform(async()=>{
        if(!file){setErrors(['Selecione um arquivo XLSX ou CSV.']);return;}
        setTable([]);setMapping(emptyMapping);setHeader(0);setPreview(null);setStatus('');
        try{const parsed=await readPriceListFile(file,delimiter);if(!parsed.length)throw Error('Arquivo vazio.');setTable(parsed);setStatus('Planilha lida. Selecione o cabeçalho e as colunas.');}
        catch(e){setErrors([e instanceof Error&&e.message.length<180?e.message:'Não foi possível ler a planilha.']);}
    });
    const review=()=>perform(async()=>{
        setStatus('');if(!file||(!catalogOnly&&(!currency||!numberLocale))){setErrors(['Selecione o arquivo e, quando houver custos, a moeda e o formato dos números.']);return;}
        const mapped=mapPriceListRows(table,header,catalogOnly?{...mapping,amount:-1}:mapping,catalogOnly?null:(numberLocale as NumberLocale));
        if(mapped.errors.length){setErrors(mapped.errors);return;}
        const input=validatePriceListInput({name:name.trim(),manufacturer:manufacturer.trim(),fileName:file.name.trim(),currency:catalogOnly?null:currency,allowNew:allowNew&&canCreate,rows:mapped.rows});
        if(!input){setErrors(['Verifique nome, fabricante e tamanho da importação.']);return;}
        const response=await previewPriceListAction(input);
        if(!response.success){setErrors([response.error]);return;}
        if(new TextEncoder().encode(JSON.stringify(response.data)).length>450000){setErrors(['Prévia muito grande. Divida a planilha em lotes menores.']);return;}
        setPreview({input,rows:response.data,requestId:crypto.randomUUID()});setStatus('Prévia validada. Confira todos os itens antes de confirmar.');
    });
    const confirm=()=>perform(async()=>{
        if(!preview)return;
        const response=await confirmPriceListAction(preview.input,preview.rows,preview.requestId);
        if(!response.success){setErrors([response.error]);return;}
        setStatus('Importação confirmada: '+response.total+' itens registrados e '+response.created+' produtos criados.');
        setPreview(null);setOpened(false);setFile(null);setTable([]);setMapping(emptyMapping);setName('');setManufacturer('');setCurrency('');setNumberLocale('');setCatalogOnly(false);setAllowNew(false);
        await reload();
        onImported?.();
    });
    const showDetails=async(batch:PriceListSummary)=>{
        const seq=++detailSeq.current;setDetailBusy(true);setDetails(null);setDetailError('');
        try{const result=await getPriceListItems(batch.id);if(seq!==detailSeq.current)return;if(!result.success)throw Error(result.error);setDetails({batch,items:result.data});}
        catch{if(seq===detailSeq.current)setDetailError('Não foi possível consultar os itens desta importação.');}
        finally{if(seq===detailSeq.current)setDetailBusy(false);}
    };
    const resetFile=()=>{setTable([]);setMapping(emptyMapping);setPreview(null);setStatus('');};
    return <div className="ds-workspace-stack">
        <PageHeader title="Tabelas de custo" description="Importe catálogos de fornecedores, com ou sem custos, sem alterar propostas existentes.">
            {permitted&&!opened&&<Button onClick={()=>{setOpened(true);setStatus('');}}><Plus aria-hidden="true"/>Importar tabela</Button>}
        </PageHeader>
        {authLoading?<p role="status" className="ds-type-body">Carregando permissões...</p>:!canRead?<PremiumEmptyState icon={FileSpreadsheet} title="Consulta restrita" description="Seu perfil não tem permissão para consultar ou importar tabelas de fornecedores."/>:<>
            {status&&<p role="status" className="ds-type-body text-foreground">{status}</p>}
            {opened&&<Card>
                <CardHeader><h2 className="ds-type-section-title">Importar tabela</h2><p className="ds-type-body text-muted-foreground">Até 500 itens, XLSX (primeira aba) ou CSV. Use SKU em formato de texto. Custos são opcionais; quando informados, devem ser positivos e sem símbolo de moeda.</p></CardHeader>
                <CardContent className="min-w-0 space-y-4">
                    {errors.length>0&&<div ref={errorRef} role="alert" tabIndex={-1} className="surface-panel p-[var(--ds-card-padding-inline)] text-foreground ds-type-body"><h3 className="ds-type-emphasis">Revise a importação</h3><ul className="list-disc pl-5">{errors.map((error,i)=><li key={i}>{error}</li>)}</ul></div>}
                    {!preview?<form onSubmit={e=>{e.preventDefault();void review();}} className="space-y-4">
                        <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
                            <div className="min-w-0 space-y-1"><Label htmlFor="price-list-name">Nome da tabela</Label><Input id="price-list-name" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></div>
                            <div className="min-w-0 space-y-1"><Label htmlFor="price-list-manufacturer">Fabricante</Label><Input id="price-list-manufacturer" required maxLength={200} value={manufacturer} onChange={e=>setManufacturer(e.target.value)}/></div>
                            <div className="min-w-0 space-y-1 md:col-span-2"><Label htmlFor="price-list-mode">Tipo de importação</Label><NativeSelect className="ds-type-control w-full" id="price-list-mode" value={catalogOnly?'catalog':'cost'} onChange={e=>{setCatalogOnly(e.target.value==='catalog');setMapping(prev=>({...prev,amount:-1}));setCurrency('');setNumberLocale('');}}><option value="cost">Produtos com custos (aceita células vazias)</option><option value="catalog">Apenas cadastro de produtos</option></NativeSelect><p className="ds-type-body text-muted-foreground">{catalogOnly?'Nenhuma coluna de custo ou moeda será importada.':'Custos não informados permanecem ausentes, sem substituir custos anteriores.'}</p></div>
                            {!catalogOnly&&<><div className="min-w-0 space-y-1"><Label htmlFor="price-list-currency">Moeda dos custos</Label><NativeSelect className="ds-type-control w-full" id="price-list-currency" required value={currency} onChange={e=>setCurrency(e.target.value as PriceListCurrency|'')}><option value="">Selecione</option><option value="BRL">BRL — Real</option><option value="USD">USD — Dólar</option></NativeSelect></div>
                            <div className="min-w-0 space-y-1"><Label htmlFor="price-list-locale">Formato dos números</Label><NativeSelect className="ds-type-control w-full" id="price-list-locale" required value={numberLocale} onChange={e=>setNumberLocale(e.target.value as NumberLocale|'')}><option value="">Selecione</option><option value="pt-BR">1.234,56</option><option value="en-US">1,234.56</option></NativeSelect></div></>}
                            <div className="min-w-0 space-y-1"><Label htmlFor="price-list-file">Arquivo de preços</Label><Input id="price-list-file" type="file" accept=".xlsx,.csv" onChange={e=>{setFile(e.target.files?.[0]??null);resetFile();}}/></div>
                            <div className="min-w-0 space-y-1"><Label htmlFor="price-list-delimiter">Separador CSV</Label><NativeSelect className="ds-type-control w-full" id="price-list-delimiter" value={delimiter} onChange={e=>{setDelimiter(e.target.value as ','|';');resetFile();}}><option value=";">Ponto e vírgula</option><option value=",">Vírgula</option></NativeSelect></div>
                            <div><Button type="button" variant="outline" disabled={busy||!file} onClick={()=>void readFile()}>Ler planilha</Button></div>
                            {canCreate&&<label className="flex items-center gap-2 ds-type-body"><input type="checkbox" checked={allowNew} onChange={e=>setAllowNew(e.target.checked)}/>Criar SKUs ausentes no catálogo (sem preço de venda)</label>}
                        </fieldset>
                        {table.length>0&&<fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
                            <legend className="ds-type-section-title">Mapeamento das colunas</legend>
                            <div className="min-w-0 space-y-1 md:col-span-2"><Label htmlFor="price-list-header">Linha do cabeçalho</Label><NativeSelect className="ds-type-control w-full" id="price-list-header" value={header} onChange={e=>{setHeader(Number(e.target.value));setMapping(emptyMapping);}}>{table.slice(0,20).map((row,i)=><option value={i} key={i}>Linha {i+1}: {row.map(v=>String(v??'')).join(' | ').slice(0,100)}</option>)}</NativeSelect></div>
                            {fields.filter(([key])=>!catalogOnly||key!=='amount').map(([key,label])=><div className="space-y-1" key={key}><Label htmlFor={'price-map-'+key}>{label}</Label><NativeSelect className="ds-type-control w-full" id={'price-map-'+key} value={mapping[key]} onChange={e=>setMapping(prev=>({...prev,[key]:Number(e.target.value)}))}><option value={-1}>Selecione</option>{(table[header]??[]).map((v,i)=><option value={i} key={i}>{i+1} — {String(v??'').slice(0,100)||'Sem título'}</option>)}</NativeSelect></div>)}
                        </fieldset>}
                        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy||!table.length}>Gerar prévia</Button><Button type="button" variant="ghost" disabled={busy} onClick={()=>{setOpened(false);setErrors([]);setStatus('');}}>Cancelar</Button></div>
                    </form>:<section aria-label="Prévia da importação" className="min-w-0 space-y-3">
                        <h3 className="ds-type-section-title">Prévia: {preview.input.name}</h3>
                        <p className="ds-type-body">{preview.rows.length} itens · {preview.rows.filter(r=>r.disposition==='create').length} novos produtos · {preview.input.manufacturer} · {preview.input.currency??'Apenas cadastro'} · {preview.rows.filter(r=>r.amount!==null).length} com custo · {preview.rows.filter(r=>r.amount===null).length} sem custo. Apenas custos informados são registrados como referências; nenhum custo anterior, preço de venda ou proposta existente será alterado.</p>
                        <ItemsTable items={preview.rows} currency={preview.input.currency}/>
                        <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={()=>void confirm()}>Confirmar importação</Button><Button variant="outline" disabled={busy} onClick={()=>{setPreview(null);setErrors([]);setStatus('');}}>Editar dados</Button></div>
                    </section>}
                    {busy&&<p role="status" className="ds-type-body">Processando...</p>}
                </CardContent>
            </Card>}
            <section aria-label="Histórico de importações" className="min-w-0 space-y-3">
                <div className="flex items-center justify-between gap-2"><h2 className="ds-type-section-title">Histórico</h2><Button variant="outline" size="sm" disabled={loading} onClick={()=>void reload()}>Atualizar</Button></div>
                {loading?<p role="status" className="ds-type-body">Carregando histórico...</p>:readError?<p role="alert" className="ds-type-body">{readError}</p>:history.length===0?<PremiumEmptyState icon={FileSpreadsheet} title="Nenhuma tabela importada" description="Importe uma planilha para cadastrar produtos e, quando disponíveis, registrar custos de referência."/>:<Card><CardContent className="min-w-0"><p className="ds-type-metadata text-muted-foreground">Exibindo {history.length} de {total} importações, das mais recentes.</p><HistoryRecords history={history} onDetails={batch=>void showDetails(batch)}/></CardContent></Card>}
                {detailBusy&&<p role="status" className="ds-type-body">Carregando itens...</p>}{detailError&&<p role="alert" className="ds-type-body">{detailError}</p>}
                {details&&<Card><CardHeader><div className="flex flex-wrap justify-between gap-2"><h3 className="ds-type-section-title">Itens: {details.batch.name}</h3><Button variant="ghost" size="sm" onClick={()=>setDetails(null)}>Fechar itens</Button></div><p className="ds-type-body text-muted-foreground">Arquivo: {details.batch.file_name}</p></CardHeader><CardContent className="min-w-0"><ItemsTable items={details.items} currency={details.batch.currency}/></CardContent></Card>}
            </section>
        </>}
    </div>;
}
