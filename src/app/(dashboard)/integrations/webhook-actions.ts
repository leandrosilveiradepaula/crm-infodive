'use server';
import * as actions from './actions';
import type {WebhookDraftInput} from '@/types/integration';
export async function getWebhooks(){return actions.getWebhooks();}
export async function createWebhook(input:WebhookDraftInput){return actions.createWebhook(input);}
export async function pauseWebhook(id:string){return actions.pauseWebhook(id);}
export async function removeWebhook(id:string){return actions.deleteWebhook(id);}
