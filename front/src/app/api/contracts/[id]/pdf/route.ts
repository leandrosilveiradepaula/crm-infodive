import { observeApi, logOperationalError } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import React from 'react';
import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { ContractService } from '@crm/back/services/ContractService';
import { ContractPdfDocument } from '@crm/back/pdf/ContractPdfDocument';

export const dynamic='force-dynamic';
async function handleGET(_request:Request,{params}:{params:Promise<{id:string}>}) {
    let ctx;
    try{ctx=await requireSessionContext();}
    catch{return NextResponse.json({error:'Unauthorized'},{status:401});}
    let contract;
    try{
        const {id}=await params;
        contract=await ContractService.getContract(ctx.userId,ctx.organizationId,id);
    }catch{return NextResponse.json({error:'Contrato indisponível.'},{status:404});}
    if(!contract.content_json?.text?.trim()||contract.content_json.text.length>100000)
        return NextResponse.json({error:'O contrato não possui texto válido para exportação.'},{status:409});
    if(contract.acceptance&&!contract.acceptance.matchesDocument)
        return NextResponse.json({error:'O comprovante precisa ser reconciliado.'},{status:409});
    try{
        const element=React.createElement(ContractPdfDocument,{contract});
        const buffer=await renderToBuffer(element as unknown as Parameters<typeof renderToBuffer>[0]);
        return new NextResponse(new Uint8Array(buffer),{headers:{
            'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="contrato-'+contract.id+'.pdf"',
            'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
        }});
    }catch(error){
        logOperationalError('api.contracts.pdf', error);
        return NextResponse.json({error:'Não foi possível gerar o PDF.'},{status:500});
    }
}

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
    return runWithNextContext(() => observeApi('contract.pdf.read', () => handleGET(_request,{params})), _request);
}
