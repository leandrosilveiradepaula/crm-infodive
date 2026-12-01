'use client';

import { useState,useEffect } from 'react';
import { FileText, Plus, Search, CheckCircle2, Clock, Eye, TrendingUp } from 'lucide-react';
import type { Contract } from '@/types/contract';
import { getContract, acceptContract, deleteContract } from '@/app/(dashboard)/contracts/actions';
import { ContractBuilder } from '@/components/contracts/ContractBuilder';
import { ContractViewer, contractStatusLabel } from '@/components/contracts/ContractViewer';
import { SignatureModal } from '@/components/contracts/SignatureModal';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ThemeInput, ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatsGrid } from '@/components/layout/StatsGrid';
import { FilterBar } from '@/components/layout/FilterBar';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';

const money=(value:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(value);
interface ContractsClientPageProps {
    initialContracts:Contract[];
    canCreateStandalone:boolean;
    initialError?:string;
}
export function ContractsClientPage({initialContracts,canCreateStandalone,initialError}:ContractsClientPageProps) {
    const router=useRouter();
    const [contracts,setContracts]=useState(initialContracts);
    const [searchTerm,setSearchTerm]=useState('');
    const [filterStatus,setFilterStatus]=useState('all');
    const [selected,setSelected]=useState<Contract|null>(null);
    const [mode,setMode]=useState<'view'|'edit'|'create'|'accept'|null>(null);
    const [loading,setLoading]=useState(false);
    const [error,setError]=useState('');
    useEffect(()=>setContracts(initialContracts),[initialContracts]);
    const filtered=contracts.filter(c=>(c.title+' '+c.company).toLowerCase().includes(searchTerm.toLowerCase())&&(filterStatus==='all'||c.status===filterStatus));
    function saved(c:Contract) {
        setContracts(prev=>[c,...prev.filter(row=>row.id!==c.id)]);
        setSelected(c);setMode('view');router.refresh();
    }
    async function openContract(id:string) {
        if(loading)return;
        setLoading(true);setError('');
        try{const c=await getContract(id);setSelected(c);setMode('view');}
        catch(err){setError(err instanceof Error?err.message:'Não foi possível abrir o contrato.');}
        finally{setLoading(false);}
    }
    async function registerAcceptance(confirmed:boolean) {
        if(!selected?.versionToken)throw new Error('Reabra o documento.');
        const result=await acceptContract(selected.id,selected.versionToken,confirmed);
        if(!result.success)throw new Error(result.error);
        saved(result.data);
    }
    async function remove() {
        if(!selected?.versionToken)throw new Error('Reabra o documento.');
        const result=await deleteContract(selected.id,selected.versionToken);
        if(!result.success)throw new Error(result.error);
        setContracts(prev=>prev.filter(c=>c.id!==selected.id));setMode(null);setSelected(null);router.refresh();
    }
    function create(){setSelected(null);setMode('create');setError('');}
    function close(){setMode(null);setSelected(null);}
    const statusColor=(status:Contract['status'])=>status==='signed'?'bg-success/10 text-success-readable border-success/20'
        :status==='declined'?'bg-destructive/10 text-destructive-readable border-destructive/20'
        :status==='sent'||status==='viewed'?'bg-info/10 text-info border-info/20':'bg-muted text-muted-foreground border-border';
    return <div className="flex-1 ds-workspace-stack">
        <PageHeader title="Gestão de Contratos" description="Gerencie rascunhos, documentos e aceites internos registrados.">
            {canCreateStandalone&&!initialError&&<Button onClick={create} size="lg"><Plus/> Novo Contrato</Button>}
        </PageHeader>
        {initialError ? <div role="alert" className="surface-panel p-5 space-y-3 text-body-ui">
            <p>{initialError}</p><Button variant="outline" onClick={()=>router.refresh()}>Tentar novamente</Button>
        </div> : <>
            <StatsGrid items={[
                {label:'Total de Contratos',value:contracts.length,description:'Documentos totais',icon:FileText,tone:'primary'},
                {label:'Aguardando',value:contracts.filter(c=>['sent','viewed'].includes(c.status)).length,description:'Registros enviados ou visualizados',icon:Clock,tone:'warning'},
                {label:'Aceites internos',value:contracts.filter(c=>c.acceptance?.matchesDocument).length,description:'Comprovantes válidos no CRM',icon:CheckCircle2,tone:'success'},
                {label:'Valor Total',value:money(contracts.reduce((total,c)=>total+c.value,0)),description:'Volume financeiro',icon:TrendingUp,tone:'primary'}
            ]}/>
            <FilterBar>
                <div className="relative flex-1 w-full">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" aria-hidden="true"/>
                    <ThemeInput aria-label="Buscar contratos" placeholder="Buscar por título ou empresa..." className="pl-11" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/>
                </div>
                <ThemeSelect aria-label="Filtrar contratos por status" value={filterStatus} onChange={e=>setFilterStatus(e.target.value)} fullWidth={false}>
                    <option value="all">Status: Todos</option><option value="draft">Rascunho</option><option value="sent">Enviado</option>
                    <option value="viewed">Visualizado</option><option value="signed">Assinado / aceite</option><option value="declined">Declinado</option>
                </ThemeSelect>
            </FilterBar>
            {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
            <div className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card shadow-card-ui">
                <div role="region" aria-label="Tabela de contratos" tabIndex={0} className="min-w-0 max-w-full overflow-x-auto focus-ring">
                    <table aria-label="Contratos" className="w-full min-w-[var(--ds-directory-table-min-width)]">
                        <thead className="bg-muted/50 border-b border-border"><tr>
                            {['Documento','Cliente','Valor','Status','Data','Ações'].map((label,i)=><th scope="col" key={label} className={'py-3 px-4 text-label-ui font-semibold text-foreground '+(i===5?'text-right':'text-left')}>{label}</th>)}
                        </tr></thead>
                        <tbody className="divide-y divide-border">{filtered.map(c=><tr key={c.id} className="group hover:bg-muted/50">
                            <td className="py-3 px-4"><button type="button" disabled={loading} onClick={()=>openContract(c.id)} className="text-left text-body-ui font-semibold text-foreground hover:text-primary focus-ring">{c.title}</button>
                                <p className="text-metadata-ui text-muted-foreground">{c.type==='nda'?'Confidencialidade':c.type==='sales'?'Venda':'Serviços'}</p></td>
                            <td className="py-3 px-4 text-body-ui">{c.company}</td>
                            <td className="py-3 px-4 text-body-ui">{money(c.value)}</td>
                            <td className="py-3 px-4"><span className={'inline-flex px-2 py-1 rounded-[var(--radius-control)] border text-metadata-ui '+statusColor(c.status)}>{contractStatusLabel(c)}</span></td>
                            <td className="py-3 px-4 text-body-ui">{c.createdAt?new Date(c.createdAt).toLocaleDateString('pt-BR'):'—'}</td>
                            <td className="py-3 px-4 text-right"><div className="flex items-center justify-end gap-2 opacity-100 transition-all md:translate-x-2 md:group-hover:translate-x-0 md:group-focus-within:translate-x-0">
                                <Button size="icon-sm" variant="ghost" disabled={loading} aria-label={'Abrir contrato '+c.title} onClick={()=>openContract(c.id)}><Eye/></Button>
                            </div></td>
                        </tr>)}</tbody>
                    </table>
                </div>
                {filtered.length===0&&<div className="p-8"><PremiumEmptyState icon={FileText} title="Nenhum Contrato" description="Nenhum contrato disponível para os filtros atuais."
                    actionLabel={canCreateStandalone?'Novo contrato':undefined} onAction={canCreateStandalone?create:undefined}/></div>}
            </div>
        </>}
        {mode==='create'&&<ContractBuilder onClose={close} onSaved={saved}/>}
        {mode==='edit'&&selected&&<ContractBuilder key={selected.id} contract={selected} onClose={()=>setMode('view')} onSaved={saved}/>}
        {mode==='view'&&selected&&<ContractViewer key={selected.id+selected.versionToken} contract={selected} onClose={close} onEdit={()=>setMode('edit')} onAccept={()=>setMode('accept')} onDelete={remove}/>}
        {mode==='accept'&&selected&&<SignatureModal contract={selected} onClose={()=>setMode('view')} onAccept={registerAcceptance}/>}
    </div>;
}
