import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextRequest } from 'next/server';
import { requireMailbox,graphRequest,mailboxResponse,mailboxFailure,MailError,requireSameOriginMailRequest,type MailConnection } from '@crm/back/lib/mail-graph';
async function handlePOST(request:NextRequest){
    let mail:MailConnection|undefined;
    try{
        requireSameOriginMailRequest(request);
        mail=await requireMailbox(request);
        if(Number(request.headers.get('content-length'))>500000)throw new MailError(413,'Mensagem muito grande.');
        const raw=await request.text();
        if(raw.length>500000)throw new MailError(413,'Mensagem muito grande.');
        let data;
        try{data=JSON.parse(raw);}catch{throw new MailError(400,'Mensagem inválida.');}
        if(!data||typeof data.to!=='string'||data.to.length>320||!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(data.to.trim())||
            typeof data.subject!=='string'||!data.subject.trim()||data.subject.length>998||
            typeof data.body!=='string'||!data.body.trim()||data.body.length>100000)throw new MailError(400,'Informe um destinatário, assunto e mensagem válidos.');
        const response=await graphRequest(mail,'/me/sendMail',{method:'POST',body:JSON.stringify({
            message:{subject:data.subject,body:{contentType:'Text',content:data.body},toRecipients:[{emailAddress:{address:data.to.trim()}}]},
            saveToSentItems:true
        })});
        if(response.status!==202)throw new MailError(502,'A Microsoft não confirmou a aceitação do envio. Confira a pasta Enviados antes de tentar novamente.');
        return mailboxResponse(mail,{success:true,accepted:true,deliveryConfirmed:false},202);
    }catch(error){return mailboxFailure(mail,error,'Não foi possível confirmar o envio. Confira a pasta Enviados antes de tentar novamente.');}
}

export async function POST(request:NextRequest) {
    return runWithNextContext(() => observeApi('mail.send', () => handlePOST(request)), request);
}
