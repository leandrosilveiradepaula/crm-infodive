import { observeApi } from '../../../../lib/operational-telemetry';
import { NextRequest } from 'next/server';
import { requireMailbox,graphRequest,mailboxResponse,mailboxFailure,MailError,requireSameOriginMailRequest,type MailConnection } from '../../../../lib/mail-graph';
// Enforce the same byte limit even when Content-Length is absent or incorrect.
async function readBody(request:NextRequest){
    const reader=request.body?.getReader();
    if(!reader)return '';
    const bytes=new Uint8Array(500000);
    let size=0;
    try{
        while(true){
            const {value,done}=await reader.read();
            if(done)break;
            if(size+value.byteLength>500000){
                try{await reader.cancel();}catch{/* keep the size error */}
                throw new MailError(413,'Mensagem muito grande.');
            }
            bytes.set(value,size);
            size+=value.byteLength;
        }
    }finally{reader.releaseLock();}
    try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size));}
    catch{throw new MailError(400,'Mensagem inválida.');}
}

async function handlePOST(request:NextRequest){
    let mail:MailConnection|undefined;
    try{
        requireSameOriginMailRequest(request);
        mail=await requireMailbox(request);
        if(Number(request.headers.get('content-length'))>500000)throw new MailError(413,'Mensagem muito grande.');
        const raw=await readBody(request);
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
    return observeApi('mail.send', () => handlePOST(request));
}
