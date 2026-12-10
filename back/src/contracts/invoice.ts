import { z } from 'zod';
import { authorizeFileUploadInputSchema } from './stored-file';

export const INVOICE_FILE_CATEGORY = 'nota_fiscal';
const INVOICE_CONTENT_TYPES = ['application/pdf', 'application/xml', 'text/xml'] as const;

export const invoiceUploadSchema = authorizeFileUploadInputSchema.pick({ file_name: true, size_bytes: true }).extend({
    content_type: z.enum(INVOICE_CONTENT_TYPES, { error: () => 'Somente XML de NF-e ou DANFE PDF são aceitos.' }),
});
export type InvoiceUploadInput = z.infer<typeof invoiceUploadSchema>;

export const attachInvoiceSchema = z.strictObject({ revision: z.number().int().positive(), file_id: z.uuid() });
export type AttachInvoiceInput = z.infer<typeof attachInvoiceSchema>;

export const requestInvoiceUploadArgsSchema = z.tuple([z.uuid(), invoiceUploadSchema]);
export const previewInvoiceArgsSchema = z.tuple([z.uuid(), z.uuid()]);
export const attachInvoiceArgsSchema = z.tuple([z.uuid(), attachInvoiceSchema]);
export const invoiceDownloadArgsSchema = z.tuple([z.uuid()]);

export interface InvoiceInstallment {
    due_date: string;
    amount_cents: number;
}

/** What the back read from the file, shown to the user before attaching it. */
export interface InvoicePreview {
    file_id: string;
    number: string;
    issued_on: string;
    total_cents: number;
    issuer: string;
    installments: InvoiceInstallment[];
}
