import { NextResponse } from 'next/server';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { beginMailboxConnection } from '@crm/back/lib/mail-connect';
import { runWithNextContext } from '@/lib/next-request-adapter';

async function handleGET(){
    try{await requireSessionContext();}
    catch{return NextResponse.json({error:'Unauthorized'},{status:401});}
    try{return NextResponse.json({url:await beginMailboxConnection()},{headers:{'Cache-Control':'private, no-store'}});}
    catch{return NextResponse.json({error:'Não foi possível iniciar a conexão Microsoft.'},{status:400});}
}

export async function GET(){
    return runWithNextContext(() => handleGET());
}
