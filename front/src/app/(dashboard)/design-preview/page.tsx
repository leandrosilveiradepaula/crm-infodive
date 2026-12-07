'use client';

import { useState } from 'react';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { CheckCircle2, CircleAlert, Plus, Search, DollarSign, Target } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { WorkspaceFrame, WorkspaceGrid, WorkspacePanel, WorkspacePanelHeader, DirectoryCardGrid } from '@/components/layout/WorkspaceComposition';
import { StatsGrid } from '@/components/layout/StatsGrid';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

export default function DesignPreviewPage() {
    const [actionExample, setActionExample] = useState('Nenhuma ação de exemplo selecionada.');
    return (
        <WorkspaceFrame>
            <PageHeader
                title="Catálogo do design system"
                description="Referência interna das primitivas compartilhadas do CRM Infodive."
            >
                <Button><Plus /> Nova ação</Button>
            </PageHeader>

            <WorkspacePanel>
                <WorkspacePanelHeader title="Composição de workspaces" description="Amostras fictícias da faixa de indicadores, painéis e proporções compartilhados; não são dados do CRM." />
                <StatsGrid items={[
                    {label:"Pipeline (exemplo)",value:"R$ 100 mil",description:"Indicador demonstrativo",icon:DollarSign,tone:"primary"},
                    {label:"Conversão (exemplo)",value:"25%",description:"Indicador demonstrativo",icon:Target,tone:"neutral"},
                ]} />
            </WorkspacePanel>
            <WorkspaceGrid>
                <WorkspacePanel span="main">
                    <WorkspacePanelHeader title="Painel principal" description="Mesmo cabeçalho, espaçamento e superfície do Dashboard, Relatórios e Vendas." />
                    <p className="ds-type-body text-muted-foreground">Conteúdo com altura intrínseca.</p>
                </WorkspacePanel>
                <WorkspacePanel span="aside">
                    <WorkspacePanelHeader title="Painel complementar" action={<Button variant="outline" size="sm">Ver detalhes</Button>} />
                    <p className="ds-type-body text-muted-foreground">Ação secundária e conteúdo responsivo.</p>
                </WorkspacePanel>
            </WorkspaceGrid>
            <WorkspacePanel>
                <WorkspacePanelHeader title="Diretórios comerciais" description="A mesma grade responsiva de Leads, Empresas, Contatos e Produtos; exemplos sem dados reais." />
                <DirectoryCardGrid>
                    {['Lead','Empresa','Contato','Produto'].map(label=><Card key={label}><CardHeader><CardTitle>{label}</CardTitle><CardDescription>Registro demonstrativo</CardDescription></CardHeader></Card>)}
                </DirectoryCardGrid>
            </WorkspacePanel>
            <section className="grid gap-4 lg:grid-cols-2">
                <Card>
                    <CardHeader>
                        <CardTitle>Ações e estados</CardTitle>
                        <CardDescription>Hierarquia clara para ações primárias, secundárias e destrutivas.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap items-center gap-3">
                        <Button>Salvar alterações</Button>
                        <Button variant="outline">Cancelar</Button>
                        <Button variant="ghost">Ver detalhes</Button>
                        <Button variant="destructive">Excluir</Button>
                        <RowActionsMenu label="Ações do registro demonstrativo" actions={[
                            {label:'Abrir detalhes',onAction:()=>setActionExample('Detalhes selecionados (exemplo).')},
                            {label:'Editar',onAction:()=>setActionExample('Editar selecionado (exemplo).')},
                            {label:'Excluir',destructive:true,onAction:()=>setActionExample('Excluir selecionado (exemplo, sem gravação).')}
                        ]} />
                        <p role="status" className="ds-type-body text-muted-foreground">{actionExample}</p>
                        <Badge className="bg-success text-success-foreground"><CheckCircle2 /> Concluído</Badge>
                        <Badge className="bg-warning text-warning-foreground"><CircleAlert /> Atenção</Badge>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Campos de formulário</CardTitle>
                        <CardDescription>Controles com altura, foco e contraste consistentes.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="catalog-search">Busca</Label>
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                                <Input id="catalog-search" className="pl-9" placeholder="Buscar cliente" />
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="catalog-note">Observação</Label>
                            <Textarea id="catalog-note" placeholder="Registre uma observação…" />
                        </div>
                    </CardContent>
                </Card>
            </section>

            <Card>
                <CardHeader>
                    <CardTitle>Tabela</CardTitle>
                    <CardDescription>Densidade legível, cabeçalho discreto e estados semânticos.</CardDescription>
                </CardHeader>
                <CardContent>
                    <Table className="table-fixed">
                        <TableHeader><TableRow><TableHead className="whitespace-normal break-words px-2">Cliente</TableHead><TableHead className="whitespace-normal break-words px-2">Status</TableHead><TableHead className="whitespace-normal break-words px-2 text-right">Responsável</TableHead></TableRow></TableHeader>
                        <TableBody>
                            <TableRow><TableCell className="whitespace-normal break-words px-2 font-medium">Empresa exemplo</TableCell><TableCell className="whitespace-normal break-words px-2"><Badge variant="secondary" className="whitespace-normal">Em andamento</Badge></TableCell><TableCell className="whitespace-normal break-words px-2 text-right">Equipe comercial</TableCell></TableRow>
                            <TableRow><TableCell className="whitespace-normal break-words px-2 font-medium">Conta demonstração</TableCell><TableCell className="whitespace-normal break-words px-2"><Badge className="whitespace-normal bg-info text-info-foreground">Qualificado</Badge></TableCell><TableCell className="whitespace-normal break-words px-2 text-right">Infodive</TableCell></TableRow>
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </WorkspaceFrame>
    );
}
