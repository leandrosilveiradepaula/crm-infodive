'use server';
import * as actions from './actions';
export async function getApiKeys(){return actions.getApiKeys();}
export async function createApiKey(name:string){return actions.createApiKey(name);}
export async function revokeApiKey(id:string){return actions.revokeApiKey(id);}
export async function removeApiKey(id:string){return actions.deleteApiKey(id);}
