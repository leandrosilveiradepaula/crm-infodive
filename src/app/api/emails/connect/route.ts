import { NextResponse } from 'next/server';
import { requireSessionContext } from '@/lib/auth-server';
import { beginMailboxConnection } from '@/lib/mail-connect';
export async function GET(){
    try{await requireSessionContext();}
    catch{return NextResponse.json({error:'Unauthorized'},{status:401});}
    try{return NextResponse.json({url:await beginMailboxConnection()},{headers:{'Cache-Control':'private, no-store'}});}
    catch{return NextResponse.json({error:'Não foi possível iniciar a conexão Microsoft.'},{status:400});}
}
