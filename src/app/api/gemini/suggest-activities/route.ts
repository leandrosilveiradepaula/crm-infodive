import { observeApi } from '@/lib/operational-telemetry';
import { readAiInput, AiPayloadError } from '../../../../lib/external-ai-policy';
import {requireSessionContext} from '@/lib/auth-server';
import {ActivityAiService} from '@/services/ActivityAiService';
import {NextResponse} from 'next/server';
async function handlePOST(request:Request){
    let ctx;
    try{ctx=await requireSessionContext();}catch{return NextResponse.json({error:'Unauthorized'},{status:401});}
    try{
        const input=await readAiInput(request,1000);
        if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['force','dealId'].includes(k))||
           input.force!==true||(input.dealId!==undefined&&typeof input.dealId!=='string'))
            return NextResponse.json({error:'Dados inválidos.'},{status:400});
        const result=await ActivityAiService.workspace(ctx.userId,ctx.organizationId,input.dealId,true);
        return NextResponse.json({success:true,...result},{headers:{'Cache-Control':'private, no-store'}});
    }catch(error){if(error instanceof AiPayloadError)return NextResponse.json({error:error.message},{status:error.status});return NextResponse.json({error:'Não foi possível gerar as recomendações comerciais.'},{status:409});}
}

export async function POST(request: Request) {
    return observeApi('activities.recommendations', () => handlePOST(request));
}
