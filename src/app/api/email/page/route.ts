import { observeApi } from '../../../../lib/operational-telemetry';
import {NextRequest} from 'next/server';
import {requireMailbox,loadMailboxFolder,isMailFolder,mailboxResponse,mailboxFailure,requireSameOriginMailRequest,MailError,type MailConnection} from '../../../../lib/mail-graph';

// Enforce the same byte limit even when Content-Length is absent or incorrect.
async function readBody(request:NextRequest){
    const reader=request.body?.getReader();
    if(!reader)return '';
    const bytes=new Uint8Array(18000);
    let size=0;
    try{
        while(true){
            const {value,done}=await reader.read();
            if(done)break;
            if(size+value.byteLength>18000){
                try{await reader.cancel();}catch{/* keep the size error */}
                throw new MailError(413,'Página inválida.');
            }
            bytes.set(value,size);
            size+=value.byteLength;
        }
    }finally{reader.releaseLock();}
    try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size));}
    catch{throw new MailError(400,'Página inválida.');}
}

async function handlePOST(request:NextRequest){
    let mail:MailConnection|undefined;
    try{
        requireSameOriginMailRequest(request);
        mail=await requireMailbox(request);
        if(Number(request.headers.get('content-length'))>18000)throw new MailError(413,'Página inválida.');
        const raw=await readBody(request);
        if(raw.length>18000)throw new MailError(413,'Página inválida.');
        let body;
        try{body=JSON.parse(raw);}catch{throw new MailError(400,'Página inválida.');}
        if(typeof body?.folder!=='string'||!isMailFolder(body.folder)||typeof body.cursor!=='string'||!body.cursor||body.cursor.length>16000)
            throw new MailError(400,'Página inválida.');
        return mailboxResponse(mail,await loadMailboxFolder(mail,body.folder,body.cursor));
    }catch(error){return mailboxFailure(mail,error,'Não foi possível carregar esta página. Atualize as mensagens.');}
}

export async function POST(request:NextRequest) {
    return observeApi('mail.page', () => handlePOST(request));
}
