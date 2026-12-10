import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({actor:vi.fn(),access:vi.fn(),renew:vi.fn()}));
vi.mock('../src/lib/request-actor',()=>({requireRequestActor:mock.actor}));
vi.mock('../src/services/MailConnectionService',async(original)=>({
    ...await original<typeof import('../src/services/MailConnectionService')>(),
    createMailConnectionService:()=>({getAccess:mock.access}),
}));
import {MailReconnectRequiredError} from '../src/services/MailConnectionService';
import {requireMailbox,graphRequest,loadMailboxFolder,loadMailboxMessage,normalizeMail,isMailFolder,mailboxResponse,requireSameOriginMailRequest} from '../src/lib/mail-graph';
const ctx={userId:'11111111-1111-4111-8111-111111111111',organizationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};
const account={displayName:'QA Mailbox',email:'qa@example.invalid',userPrincipalName:null};
const message={id:'AA/==',sender:{emailAddress:{address:'qa@example.invalid',name:'QA'}},subject:'Synthetic',receivedDateTime:'2026-11-30T13:00:00Z',bodyPreview:'Preview'};
const connectionId='a'.repeat(64);
const mail=()=>({ctx,connectionId,account,access:'old',renewed:false,renew:mock.renew});
describe('bounded Graph mailbox integration',()=>{
    beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('SESSION_SECRET','synthetic-mail-test-secret-not-production');mock.actor.mockResolvedValue({...ctx,role:'vendedor'});vi.stubGlobal('fetch',vi.fn());});
    afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
    it('opens the mailbox with the token stored for the current Usuário',async()=>{
        mock.access.mockResolvedValue({accessToken:'stored',connectionId,account});
        expect(await requireMailbox()).toMatchObject({ctx,connectionId,account,access:'stored'});
        expect(mock.access).toHaveBeenCalledWith(expect.objectContaining({userId:ctx.userId}),{forceRefresh:false});
    });
    it('asks to reconnect without calling Graph when there is no stored connection or CRM session',async()=>{
        mock.access.mockRejectedValue(new MailReconnectRequiredError());
        await expect(requireMailbox()).rejects.toMatchObject({status:401,message:'Reconecte sua conta Office 365.'});
        mock.access.mockRejectedValue(new Error('provider down'));
        await expect(requireMailbox()).rejects.toMatchObject({status:502});
        mock.actor.mockRejectedValue(new Error('no session'));
        await expect(requireMailbox()).rejects.toMatchObject({status:401});
        expect(fetch).not.toHaveBeenCalled();
    });
    it('uses a fixed mailbox folder and does not follow provider nextLink',async()=>{
        vi.mocked(fetch).mockResolvedValue(Response.json({value:[message],'@odata.nextLink':'https://untrusted.invalid'}));
        const data=await loadMailboxFolder(mail(),'sent');
        expect(data.hasMore).toBe(true);expect(data.nextCursor).toBeNull();
        expect(data.emails[0].preview).toBe('Preview');
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(vi.mocked(fetch).mock.calls[0][0]).toContain('https://graph.microsoft.com/v1.0/me/mailFolders/sentitems/messages?');
        expect(isMailFolder('https://untrusted.invalid')).toBe(false);
    });
    it('uses only an authenticated provider continuation for the same folder',async()=>{
        const link='https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=30&$skiptoken=opaque%2Bvalue';
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({value:[message],'@odata.nextLink':link}));
        const first=await loadMailboxFolder(mail(),'inbox');
        expect(first.nextCursor).toBeTruthy();
        expect(first.nextCursor).not.toContain('graph.microsoft.com');
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({value:[{...message,id:'second'}]}));
        const second=await loadMailboxFolder(mail(),'inbox',first.nextCursor!);
        expect(second.emails[0].id).toBe('second');expect(second.nextCursor).toBeNull();
        expect(vi.mocked(fetch).mock.calls[1][0]).toBe(link);
        await expect(loadMailboxFolder(mail(),'sent',first.nextCursor!)).rejects.toThrow('Página expirada');
        await expect(loadMailboxFolder({...mail(),connectionId:'b'.repeat(64)},'inbox',first.nextCursor!)).rejects.toThrow('Página expirada');
        await expect(loadMailboxFolder(mail(),'inbox',first.nextCursor!+'!')).rejects.toThrow('Página expirada');
        expect(fetch).toHaveBeenCalledTimes(2);
    });
    it('requires same-origin mailbox mutations and never hands tokens to the browser',()=>{
        vi.stubEnv('NEXT_PUBLIC_SITE_URL','https://crm.example.invalid');
        const req=(origin:string,site='same-origin')=>new Request('https://crm.example.invalid/api/email/send',{method:'POST',headers:{origin,'sec-fetch-site':site}});
        expect(()=>requireSameOriginMailRequest(req('https://crm.example.invalid'))).not.toThrow();
        expect(()=>requireSameOriginMailRequest(req('https://untrusted.invalid','cross-site'))).toThrow();
        const response=mailboxResponse({success:true});
        expect(response.headers.getSetCookie()).toEqual([]);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
    });
    it('loads actual plain text by encoded id and refuses unexpected HTML',async()=>{
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({...message,body:{contentType:'text',content:'Actual body'}}));
        expect((await loadMailboxMessage(mail(),message.id)).body).toBe('Actual body');
        expect(vi.mocked(fetch).mock.calls[0][0]).toContain('AA%2F%3D%3D');
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({...message,body:{contentType:'html',content:'<script>alert(1)</script>'}}));
        await expect(loadMailboxMessage(mail(),message.id)).rejects.toThrow('formato de texto');
        await expect(loadMailboxMessage(mail(),'../other')).rejects.toThrow('Mensagem inválida');
    });
    it('does not retry an ambiguous send failure',async()=>{
        vi.mocked(fetch).mockRejectedValue(new Error('timeout'));
        await expect(graphRequest(mail(),'/me/sendMail',{method:'POST'})).rejects.toThrow();
        expect(fetch).toHaveBeenCalledTimes(1);expect(mock.renew).not.toHaveBeenCalled();
    });
    it('refreshes only after explicit unauthorized response, then retries once',async()=>{
        vi.mocked(fetch).mockResolvedValueOnce(new Response(null,{status:401})).mockResolvedValueOnce(new Response(null,{status:202}));
        mock.renew.mockResolvedValue('new');
        const m=mail();
        expect((await graphRequest(m,'/me/sendMail',{method:'POST'})).status).toBe(202);
        expect(m).toMatchObject({access:'new',renewed:true});
        expect(vi.mocked(fetch).mock.calls[1][1]!.headers).toMatchObject({Authorization:'Bearer new'});
        expect(fetch).toHaveBeenCalledTimes(2);
    });
    it('validates message identity and date rather than fabricating values',()=>{
        expect(()=>normalizeMail({...message,id:undefined})).toThrow();
        expect(()=>normalizeMail({...message,receivedDateTime:'invalid'})).toThrow();
    });
});
