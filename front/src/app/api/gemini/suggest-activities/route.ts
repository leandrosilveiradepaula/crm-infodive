import {requireSessionContext} from '@crm/back/lib/auth-server';
import {ActivityAiService} from '@crm/back/services/ActivityAiService';
import {runWithNextContext} from '@/lib/next-request-adapter';
import {NextResponse} from 'next/server';
async function handlePOST(request:Request){
    let ctx;
    try{ctx=await requireSessionContext();}catch{return NextResponse.json({error:'Unauthorized'},{status:401});}
    try{
        const text=await request.text();
        if(text.length>1000)return NextResponse.json({error:'Dados inválidos.'},{status:400});
        const input=JSON.parse(text);
        if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['force','dealId'].includes(k))||
           input.force!==true||(input.dealId!==undefined&&typeof input.dealId!=='string'))
            return NextResponse.json({error:'Dados inválidos.'},{status:400});
        const result=await ActivityAiService.workspace(ctx.userId,ctx.organizationId,input.dealId,true);
        return NextResponse.json({success:true,...result},{headers:{'Cache-Control':'private, no-store'}});
    }catch{return NextResponse.json({error:'Não foi possível gerar as recomendações comerciais.'},{status:409});}
}

export async function POST(request:Request){
    return runWithNextContext(() => handlePOST(request), request);
}
