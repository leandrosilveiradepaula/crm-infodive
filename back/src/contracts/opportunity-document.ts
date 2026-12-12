import { z } from 'zod';
import { authorizeFileUploadInputSchema } from './stored-file';

/** Documentos anexados a uma Oportunidade: arquivos privados no bucket, ligados à entidade `deal` (AD-11). */
export const opportunityDocumentUploadSchema = authorizeFileUploadInputSchema.omit({ entity_type: true, entity_id: true });
export type OpportunityDocumentUploadInput = z.input<typeof opportunityDocumentUploadSchema>;

export const listOpportunityDocumentsArgsSchema = z.tuple([z.uuid()]);
export const requestOpportunityDocumentUploadArgsSchema = z.tuple([z.uuid(), opportunityDocumentUploadSchema]);
export const confirmOpportunityDocumentUploadArgsSchema = z.tuple([z.uuid(), z.uuid()]);
export const opportunityDocumentFileArgsSchema = z.tuple([z.uuid()]);
