import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {sealMailCursor,openMailCursor,mailContinuationPath} from '../src/lib/mail-cursor';
const ctx={userId:'actor',organizationId:'org'},id='a'.repeat(64);
const link='https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$skiptoken=opaque%2Bvalue&$top=30';
describe('authenticated mailbox continuation',()=>{
    beforeEach(()=>{vi.stubEnv('SESSION_SECRET','synthetic-mail-cursor-key-for-tests-only');vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-30T13:00:00Z'));});
    afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
    it('preserves the opaque continuation and binds it to folder, user, tenant and connection',()=>{
        const token=sealMailCursor(ctx,id,'inbox',link);
        expect(openMailCursor(ctx,id,'inbox',token)).toBe(link);
        expect(mailContinuationPath(link,'inbox')).toBe('/me/mailFolders/inbox/messages?$skiptoken=opaque%2Bvalue&$top=30');
        expect(()=>openMailCursor({...ctx,organizationId:'other'},id,'inbox',token)).toThrow();
        expect(()=>openMailCursor({...ctx,userId:'other'},id,'inbox',token)).toThrow();
        expect(()=>openMailCursor(ctx,'b'.repeat(64),'inbox',token)).toThrow();
        expect(()=>openMailCursor(ctx,id,'sentitems',token)).toThrow();
        vi.advanceTimersByTime(15*60*1000);
        expect(()=>openMailCursor(ctx,id,'inbox',token)).toThrow();
    });
    it.each(['https://graph.microsoft.com.evil.invalid/v1.0/me/mailFolders/inbox/messages?$top=30','http://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=30','https://user@graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=30','https://graph.microsoft.com/v1.0/me/messages?$top=30','https://graph.microsoft.com/v1.0/me/mailFolders/sentitems/messages?$top=30','https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=30#fragment'])('refuses continuation outside the same Graph folder',bad=>{
        expect(()=>sealMailCursor(ctx,id,'inbox',bad)).toThrow();
    });
});
