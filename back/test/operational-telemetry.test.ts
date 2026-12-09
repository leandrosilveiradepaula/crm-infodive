import {afterEach,describe,expect,it,vi} from 'vitest';
import { observeApi } from '../src/lib/operational-telemetry';

afterEach(()=>vi.restoreAllMocks());
describe('safe operational telemetry',()=>{
    it('preserves the response object, binary body, status and cookies and records only metadata',async()=>{
        const log=vi.spyOn(console,'info').mockImplementation(()=>{});
        const original=new Response(new Uint8Array([1,2,3]),{status:202,headers:{'Set-Cookie':'private-cookie=synthetic; HttpOnly','Content-Type':'application/octet-stream'}});
        const actual=await observeApi('mail.send',async()=>original);
        expect(actual).toBe(original);
        expect(actual.status).toBe(202);
        expect(actual.headers.get('Set-Cookie')).toContain('private-cookie=synthetic');
        expect(new Uint8Array(await actual.arrayBuffer())).toEqual(new Uint8Array([1,2,3]));
        const event=JSON.parse(String(log.mock.calls[0][0]));
        expect(Object.keys(event).sort()).toEqual(['event','version','operation','requestId','status','outcome','durationMs'].sort());
        expect(event).toMatchObject({event:'crm.api',operation:'mail.send',requestId:actual.headers.get('X-CRM-Request-Id'),status:202,outcome:'response'});
        expect(event.durationMs).toBeGreaterThanOrEqual(0);
        expect(JSON.stringify(event)).not.toContain('synthetic');
    });
    it('records actual error status and never logs the response body',async()=>{
        const log=vi.spyOn(console,'error').mockImplementation(()=>{});
        const response=await observeApi('mail.sync.read',async()=>new Response('private customer payload',{status:502}));
        expect(response.status).toBe(502);
        expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({status:502,outcome:'response'});
        expect(String(log.mock.calls[0][0])).not.toContain('customer');
    });
    it('rethrows exactly the same exception without recording its message or stack',async()=>{
        const log=vi.spyOn(console,'error').mockImplementation(()=>{});
        const error=new Error('private token');
        await expect(observeApi('proposal.draft.save',async()=>{throw error;})).rejects.toBe(error);
        expect(JSON.parse(String(log.mock.calls[0][0]))).toMatchObject({status:null,outcome:'exception'});
        expect(String(log.mock.calls[0][0])).not.toContain('private token');
    });
    it('does not fail a response when logging is unavailable or headers are immutable',async()=>{
        vi.spyOn(console,'info').mockImplementation(()=>{throw Error('logger unavailable');});
        const response=Response.redirect('https://example.invalid/',302);
        expect(await observeApi('mail.page',async()=>response)).toBe(response);
    });
    it('generates independent request IDs rather than reusing caller input',async()=>{
        vi.spyOn(console,'info').mockImplementation(()=>{});
        const a=await observeApi('mail.page',async()=>new Response(null,{headers:{'X-CRM-Request-Id':'caller-value'}}));
        const b=await observeApi('mail.page',async()=>new Response(null));
        expect(a.headers.get('X-CRM-Request-Id')).not.toBe('caller-value');
        expect(a.headers.get('X-CRM-Request-Id')).not.toBe(b.headers.get('X-CRM-Request-Id'));
    });
});
