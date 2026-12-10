import { observeApi } from '../../../../../lib/operational-telemetry';
import React from 'react';
import { NextResponse } from 'next/server';
import { renderToBuffer } from '@react-pdf/renderer';
import { requireSessionContext } from '@/lib/auth-server';
import { ContractService, ContractServiceError } from '../../../../../services/ContractService';
import { ContractPdfDocument } from '@/components/contracts/ContractPdfDocument';

export const dynamic='force-dynamic';
async function handleGET(_request:Request,{params}:{params:Promise<{id:string}>}) {
    let ctx;
    try{ctx=await requireSessionContext();}
    catch{return NextResponse.json({error:'Unauthorized'},{status:401});}
    let contract;
    try{
        const {id}=await params;
        contract=await ContractService.getContract(ctx.userId,ctx.organizationId,id);
    }catch(error){
        // The service preserves expected access/validation failures, but a
        // rejected transport or an invalid projection is not a missing contract.
        if(error instanceof ContractServiceError &&
            error.message!=='Resposta de contrato inválida.' && error.message!=='Comprovante de aceite inválido.')
            return NextResponse.json({error:'Contrato indisponível.'},{status:404});
        return NextResponse.json({error:'Não foi possível carregar o contrato.'},{status:502});
    }
    const text=contract.content_json?.text;
    if(typeof text!=='string'||!text.trim()||text.length>100000)
        return NextResponse.json({error:'O contrato não possui texto válido para exportação.'},{status:409});
    if(contract.acceptance&&!contract.acceptance.matchesDocument)
        return NextResponse.json({error:'O comprovante precisa ser reconciliado.'},{status:409});
    try{
        const element=React.createElement(ContractPdfDocument,{contract});
        const buffer=await renderToBuffer(element as any);
        return new NextResponse(new Uint8Array(buffer),{headers:{
            'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="contrato-'+contract.id+'.pdf"',
            'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
        }});
    }catch{
        console.error('[ContractPDF] render failed');
        return NextResponse.json({error:'Não foi possível gerar o PDF.'},{status:500});
    }
}

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
    return observeApi('contract.pdf.read', () => handleGET(_request,{params}));
}
