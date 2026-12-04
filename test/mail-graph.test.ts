import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({session:vi.fn(),refresh:vi.fn()}));
vi.mock('../src/lib/auth-server',()=>({requireSessionContext:mock.session}));
vi.mock('../src/lib/microsoft-auth',()=>({refreshMicrosoftToken:mock.refresh}));
import {NextRequest} from 'next/server';
import {bindMailTokens} from '../src/lib/mail-binding';
import {requireMailbox,graphRequest,loadMailboxFolder,loadMailboxMessage,loadMailboxProfile,normalizeMail,isMailFolder,mailboxResponse,requireSameOriginMailRequest} from '../src/lib/mail-graph';
const ctx={userId:'11111111-1111-4111-8111-111111111111',organizationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};
const message={id:'AA/==',sender:{emailAddress:{address:'qa@example.invalid',name:'QA'}},subject:'Synthetic',receivedDateTime:'2026-11-30T13:00:00Z',bodyPreview:'Preview'};
const connectionId='a'.repeat(64);
const mail=()=>({ctx,connectionId,access:'old',refresh:'refresh',changed:false});
describe('bounded Graph mailbox integration',()=>{
    beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('SESSION_SECRET','synthetic-mail-test-secret-not-production');mock.session.mockResolvedValue(ctx);vi.stubGlobal('fetch',vi.fn());});
    afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
    it('rejects unbound legacy cookies before any provider request',async()=>{
        await expect(requireMailbox(new NextRequest('https://crm.example.invalid/api/email/sync',{headers:{cookie:'crm_provider_token=old'}}))).rejects.toThrow('Reconecte');
        expect(fetch).not.toHaveBeenCalled();
    });
    it('accepts a binding tied to the current CRM identity',async()=>{
        const binding=bindMailTokens(ctx,'old','refresh',connectionId);
        const req=new NextRequest('https://crm.example.invalid/api/email/sync',{headers:{cookie:'crm_provider_token=old; crm_refresh_token=refresh; crm_mail_binding='+binding+'; crm_mail_connection='+connectionId}});
        expect(await requireMailbox(req)).toMatchObject({ctx,connectionId,access:'old',refresh:'refresh'});
        const disconnected=new NextRequest('https://crm.example.invalid/api/email/sync',{headers:{cookie:'crm_provider_token=old; crm_refresh_token=refresh; crm_mail_binding='+binding}});
        await expect(requireMailbox(disconnected)).rejects.toThrow('Reconecte');
        mock.session.mockResolvedValue({...ctx,organizationId:'other'});
        await expect(requireMailbox(req)).rejects.toThrow('Reconecte');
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
    it('returns only the provider-confirmed mailbox profile',async()=>{
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({id:'provider-identity',displayName:'QA Mailbox',mail:'qa@example.invalid',userPrincipalName:'login@example.invalid',token:'not returned'}));
        expect(await loadMailboxProfile(mail())).toEqual({displayName:'QA Mailbox',email:'qa@example.invalid',userPrincipalName:'login@example.invalid'});
        vi.mocked(fetch).mockResolvedValueOnce(Response.json({displayName:'Unconfirmed'}));
        await expect(loadMailboxProfile(mail())).rejects.toThrow('Identidade Microsoft inválida');
    });
    it('requires same-origin mailbox mutations and does not renew the connection nonce',()=>{
        vi.stubEnv('NEXT_PUBLIC_SITE_URL','https://crm.example.invalid');
        const req=(origin:string,site='same-origin')=>new NextRequest('https://crm.example.invalid/api/email/send',{method:'POST',headers:{origin,'sec-fetch-site':site}});
        expect(()=>requireSameOriginMailRequest(req('https://crm.example.invalid'))).not.toThrow();
        expect(()=>requireSameOriginMailRequest(req('https://untrusted.invalid','cross-site'))).toThrow();
        const response=mailboxResponse({...mail(),changed:true,access:'new'},{success:true});
        const setCookies=response.headers.getSetCookie();
        expect(setCookies.some(cookie=>cookie.startsWith('crm_mail_binding='))).toBe(true);
        expect(setCookies.some(cookie=>cookie.startsWith('crm_mail_connection='))).toBe(false);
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
        expect(fetch).toHaveBeenCalledTimes(1);expect(mock.refresh).not.toHaveBeenCalled();
    });
    it('refreshes only after explicit unauthorized response, then retries once',async()=>{
        vi.mocked(fetch).mockResolvedValueOnce(new Response(null,{status:401})).mockResolvedValueOnce(new Response(null,{status:202}));
        mock.refresh.mockResolvedValue({accessToken:'new',refreshToken:'rotated',expiresIn:3600});
        const m=mail();
        expect((await graphRequest(m,'/me/sendMail',{method:'POST'})).status).toBe(202);
        expect(m).toMatchObject({access:'new',refresh:'rotated',changed:true});
        expect(fetch).toHaveBeenCalledTimes(2);
    });
    it('validates message identity and date rather than fabricating values',()=>{
        expect(()=>normalizeMail({...message,id:undefined})).toThrow();
        expect(()=>normalizeMail({...message,receivedDateTime:'invalid'})).toThrow();
    });
});
