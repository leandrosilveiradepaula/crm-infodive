'use client';

import { useState, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Upload, FileSpreadsheet, Loader2, CheckCircle2, AlertTriangle, X, ArrowRight, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { LEGACY_XLS_UNSUPPORTED_ERROR, parseCSV, parseExcel, type ExcelRow } from '@/utils/excelParser';
import { bulkCreateAccounts } from '@/api-clients/customers';
import { useRouter } from 'next/navigation';
import {
    CUSTOMER_IMPORT_FIELDS,
    MAX_ACCOUNT_IMPORT_ROWS,
    applyCustomerMapping,
    detectCustomerColumns,
    findCustomerHeaderRow,
    type CustomerColumnMapping,
    type CustomerImportFieldKey,
    type ImportedCustomerRowPayload,
} from '@crm/back/contracts/customer-import';

interface ImportCustomersModalProps {
    isOpen: boolean;
    onClose: () => void;
}

type ImportStep = 'upload' | 'mapping' | 'preview' | 'report';

interface ImportReport {
    created: number;
    updated: number;
    failed: number;
    errors: string[];
}

export function ImportCustomersModal({ isOpen, onClose }: ImportCustomersModalProps) {
    const router = useRouter();
    const [step, setStep] = useState<ImportStep>('upload');
    const [file, setFile] = useState<File | null>(null);
    const [loading, setLoading] = useState(false);
    const [importing, setImporting] = useState(false);
    const [headers, setHeaders] = useState<string[]>([]);
    const [rawRows, setRawRows] = useState<ExcelRow[]>([]);
    const [mapping, setMapping] = useState<CustomerColumnMapping>({});
    const [parsedData, setParsedData] = useState<ImportedCustomerRowPayload[]>([]);
    const [report, setReport] = useState<ImportReport | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const resetState = () => {
        setStep('upload');
        setFile(null);
        setHeaders([]);
        setRawRows([]);
        setMapping({});
        setParsedData([]);
        setReport(null);
    };

    const handleClose = () => {
        resetState();
        onClose();
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        if (selectedFile) {
            setFile(selectedFile);
            setHeaders([]);
            setRawRows([]);
            setMapping({});
            setParsedData([]);
            setReport(null);
        }
    };

    const processFile = async () => {
        if (!file) return;

        setLoading(true);
        try {
            let rows: ExcelRow[];
            if (/\.csv$/i.test(file.name)) {
                rows = await parseCSV(file);
            } else if (/\.xlsx$/i.test(file.name)) {
                rows = await parseExcel(file);
            } else if (/\.xls$/i.test(file.name)) {
                throw new Error(LEGACY_XLS_UNSUPPORTED_ERROR);
            } else {
                throw new Error('Formato não suportado. Use arquivos .xlsx ou .csv.');
            }

            const nonEmptyRows = rows.filter(
                (row) => Array.isArray(row) && row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== ''),
            );

            if (nonEmptyRows.length < 2) {
                throw new Error('A planilha precisa ter uma linha de cabeçalho e ao menos uma linha de dados.');
            }

            const { headerRow, index } = findCustomerHeaderRow(nonEmptyRows);
            const dataRows = nonEmptyRows.slice(index + 1);

            if (dataRows.length === 0) {
                throw new Error('Nenhuma linha de dados encontrada abaixo do cabeçalho.');
            }

            if (dataRows.length > MAX_ACCOUNT_IMPORT_ROWS) {
                throw new Error(`A importação permite no máximo ${MAX_ACCOUNT_IMPORT_ROWS} contas por arquivo.`);
            }

            setHeaders(headerRow);
            setRawRows(dataRows);
            setMapping(detectCustomerColumns(headerRow));
            setStep('mapping');
            toast.success('Planilha lida. Confira o mapeamento das colunas.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Erro ao processar planilha.');
        } finally {
            setLoading(false);
        }
    };

    const handleMappingChange = (field: CustomerImportFieldKey, headerValue: string) => {
        setMapping((prev) => {
            const next = { ...prev };
            if (!headerValue) {
                delete next[field];
            } else {
                next[field] = headerValue;
            }
            return next;
        });
    };

    const handleBuildPreview = () => {
        if (!mapping.name) {
            toast.error('Selecione a coluna obrigatória de Razão Social / Nome.');
            return;
        }
        const mapped = applyCustomerMapping(rawRows, mapping, headers);
        if (mapped.length === 0) {
            toast.error('Nenhuma conta válida encontrada para prévia.');
            return;
        }
        setParsedData(mapped);
        setStep('preview');
    };

    const confirmImport = async () => {
        if (parsedData.length === 0) return;

        setImporting(true);
        try {
            const result = await bulkCreateAccounts(parsedData);
            router.refresh();

            if (result.errors && result.errors.length > 0) {
                setReport(result);
                setStep('report');
                toast.warning(
                    `Importação concluída: ${result.created} criados, ${result.updated} atualizados e ${result.errors.length} erros.`,
                );
                return;
            }

            toast.success(`Sucesso! ${result.created} criados, ${result.updated} atualizados.`);
            handleClose();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Erro na importação final.');
        } finally {
            setImporting(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={(open) => { if (!open) handleClose(); }}>
            <DialogContent className="sm:max-w-4xl bg-card border-border text-foreground p-0 overflow-hidden">
                <DialogHeader className="p-6 border-b border-border bg-surface-subtle">
                    <DialogTitle className="flex items-center gap-2 text-section-title font-bold">
                        <div className="p-2 bg-primary/10 rounded-[var(--radius-control)] border border-primary/20">
                            <FileSpreadsheet className="h-5 w-5 text-primary" />
                        </div>
                        Importar Empresas por Planilha
                    </DialogTitle>
                </DialogHeader>

                <div className="p-6">
                    {step === 'upload' && (
                        <div className="space-y-6">
                            <div
                                className="border-2 border-dashed border-border rounded-[var(--radius-panel)] p-12 text-center hover:border-primary/50 hover:bg-primary/5 transition-all cursor-pointer group"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <input
                                    type="file"
                                    ref={fileInputRef}
                                    onChange={handleFileChange}
                                    accept=".csv, .xlsx"
                                    className="hidden"
                                />
                                <div className="flex flex-col items-center gap-4">
                                    <div className="p-4 bg-muted rounded-full group-hover:bg-primary/10 group-hover:scale-110 transition-all">
                                        <Upload className="h-8 w-8 text-muted-foreground group-hover:text-primary" />
                                    </div>
                                    <div>
                                        <p className="text-body-ui font-bold text-foreground">
                                            {file ? file.name : 'Selecione ou arraste sua planilha'}
                                        </p>
                                        <p className="text-metadata-ui text-muted-foreground mt-1">
                                            Suporta .XLSX e .CSV (até 1.000 contas por arquivo)
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-surface-subtle border border-border rounded-[var(--radius-panel)] p-4 text-metadata-ui text-muted-foreground">
                                Na próxima etapa você escolhe manualmente qual coluna da planilha corresponde a cada campo do CRM antes de importar.
                            </div>

                            <div className="flex justify-end gap-3">
                                <Button type="button" variant="ghost" onClick={handleClose}>Cancelar</Button>
                                <Button
                                    type="button"
                                    disabled={!file || loading}
                                    onClick={processFile}
                                    className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-8"
                                >
                                    {loading ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            Lendo planilha...
                                        </>
                                    ) : (
                                        'Ler Planilha'
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}

                    {step === 'mapping' && (
                        <div className="space-y-6">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <h3 className="text-body-ui font-bold text-foreground">Mapeamento Manual de Colunas</h3>
                                    <p className="text-metadata-ui text-muted-foreground">
                                        {rawRows.length} linha(s) detectadas em {file?.name}. Associe as colunas desejadas.
                                    </p>
                                </div>
                                <Button type="button" variant="ghost" size="sm" onClick={resetState} className="h-8 text-metadata-ui font-semibold ds-case-default">
                                    <X className="h-3 w-3 mr-1" /> Trocar Arquivo
                                </Button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[380px] overflow-y-auto pr-1">
                                {CUSTOMER_IMPORT_FIELDS.map((field) => {
                                    const selectId = `customer-import-map-${field.key}`;
                                    return (
                                        <div key={field.key} className="space-y-1">
                                            <label htmlFor={selectId} className="block text-metadata-ui font-semibold text-foreground">
                                                {field.label}
                                                {field.required ? ' *' : ''}
                                            </label>
                                            <NativeSelect
                                                id={selectId}
                                                aria-label={`Coluna para ${field.label}`}
                                                value={mapping[field.key] ?? ''}
                                                onChange={(e) => handleMappingChange(field.key, e.target.value)}
                                                className="w-full p-2 rounded-[var(--radius-control)] bg-background border border-border text-foreground ds-type-control"
                                            >
                                                <option value="">Não importar</option>
                                                {headers.map((header) => (
                                                    <option key={header} value={header}>
                                                        {header}
                                                    </option>
                                                ))}
                                            </NativeSelect>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="flex justify-between gap-3 pt-2 border-t border-border">
                                <Button type="button" variant="outline" onClick={() => setStep('upload')}>
                                    <ArrowLeft className="mr-2 h-4 w-4" />
                                    Voltar
                                </Button>
                                <Button
                                    type="button"
                                    onClick={handleBuildPreview}
                                    disabled={!mapping.name}
                                    className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-8"
                                >
                                    Ver Prévia
                                    <ArrowRight className="ml-2 h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                    )}

                    {step === 'preview' && (
                        <div className="space-y-6">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <CheckCircle2 className="h-5 w-5 text-success-readable" />
                                    <h3 className="text-body-ui font-bold">Prévia da Importação</h3>
                                    <span className="px-2 py-0.5 bg-success-subtle text-success-readable text-metadata-ui font-semibold rounded-full ds-case-default">
                                        {parsedData.length} Registro(s)
                                    </span>
                                </div>
                                <Button type="button" variant="ghost" size="sm" onClick={resetState} className="h-8 text-metadata-ui font-semibold ds-case-default">
                                    <X className="h-3 w-3 mr-1" /> Trocar Arquivo
                                </Button>
                            </div>

                            <div className="max-h-[400px] overflow-y-auto border border-border rounded-[var(--radius-panel)]">
                                <table className="w-full text-metadata-ui">
                                    <thead className="bg-muted/50 sticky top-0 z-10">
                                        <tr className="border-b border-border">
                                            <th className="text-left p-3 font-semibold ds-case-default tracking-normal text-metadata-ui text-muted-foreground">Empresa / CNPJ</th>
                                            <th className="text-left p-3 font-semibold ds-case-default tracking-normal text-metadata-ui text-muted-foreground">Localização</th>
                                            <th className="text-left p-3 font-semibold ds-case-default tracking-normal text-metadata-ui text-muted-foreground">Contato Principal</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/50">
                                        {parsedData.map((item, idx) => (
                                            <tr key={idx} className="hover:bg-muted/20 transition-colors">
                                                <td className="p-3">
                                                    <p className="font-bold text-foreground">{item.name || '—'}</p>
                                                    <p className="text-metadata-ui text-muted-foreground font-mono">{item.cnpj || 'Sem CNPJ'}</p>
                                                </td>
                                                <td className="p-3">
                                                    <p className="text-muted-foreground">
                                                        {[item.city, item.state].filter(Boolean).join(' - ') || '—'}
                                                    </p>
                                                    <p className="text-metadata-ui text-muted-foreground truncate max-w-[200px]">
                                                        {[item.street, item.number].filter(Boolean).join(', ') || '—'}
                                                    </p>
                                                </td>
                                                <td className="p-3">
                                                    {item.contacts?.map((c, cIdx) => (
                                                        <div key={cIdx} className="mb-1 last:mb-0">
                                                            <p className="font-medium text-foreground">{c.name}</p>
                                                            <p className="text-metadata-ui text-muted-foreground">{c.email || c.mobile_phone || '—'}</p>
                                                        </div>
                                                    ))}
                                                    {!item.contacts?.length && <span className="text-muted-foreground italic opacity-50">Nenhum</span>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="bg-surface-subtle border border-border rounded-[var(--radius-panel)] p-4 flex gap-3 text-metadata-ui text-foreground">
                                <AlertTriangle className="h-4 w-4 shrink-0 text-warning-readable" />
                                <p>
                                    Contas com o mesmo CNPJ já existentes no CRM serão <strong>atualizadas</strong>. Linhas inválidas serão exibidas no relatório sem impedir as demais.
                                </p>
                            </div>

                            <div className="flex justify-end gap-3 pt-2">
                                <Button type="button" variant="outline" onClick={() => setStep('mapping')}>Ajustar Mapeamento</Button>
                                <Button
                                    type="button"
                                    onClick={confirmImport}
                                    disabled={importing}
                                    className="bg-success hover:bg-success text-primary-foreground font-bold px-10 shadow-card-ui shadow-success/20"
                                >
                                    {importing ? (
                                        <>
                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            Importando...
                                        </>
                                    ) : (
                                        <>
                                            Confirmar e Importar
                                            <ArrowRight className="ml-2 h-4 w-4" />
                                        </>
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}

                    {step === 'report' && report && (
                        <div className="space-y-6">
                            <div className="flex flex-wrap items-center gap-3">
                                <span className="px-3 py-1 bg-success-subtle text-success-readable text-metadata-ui font-semibold rounded-full">
                                    {report.created} criada(s)
                                </span>
                                <span className="px-3 py-1 bg-surface-subtle text-foreground text-metadata-ui font-semibold rounded-full border border-border">
                                    {report.updated} atualizada(s)
                                </span>
                                <span className="px-3 py-1 bg-destructive-subtle text-destructive-readable text-metadata-ui font-semibold rounded-full">
                                    {report.failed} com erro
                                </span>
                            </div>

                            <div role="alert" className="border border-destructive/30 bg-destructive-subtle rounded-[var(--radius-panel)] p-4 space-y-2 max-h-[300px] overflow-y-auto">
                                <h3 className="text-body-ui font-bold text-destructive-readable">Relatório de erros por linha</h3>
                                <ul className="list-disc pl-5 space-y-1 text-metadata-ui text-foreground">
                                    {report.errors.map((err, idx) => (
                                        <li key={idx}>{err}</li>
                                    ))}
                                </ul>
                            </div>

                            <div className="flex justify-end gap-3">
                                <Button type="button" variant="outline" onClick={resetState}>Nova Importação</Button>
                                <Button type="button" onClick={handleClose}>Concluir</Button>
                            </div>
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
