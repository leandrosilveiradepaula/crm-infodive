import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {bindMailTokens,validMailTokens,createMailIntent,validMailIntent,MAIL_INTENT_TTL,MAIL_BINDING_TTL,newMailConnectionId} from '../src/lib/mail-binding';
const ctx={userId:'11111111-1111-4111-8111-111111111111',organizationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};
const connection='a'.repeat(64);
describe('Office 365 session binding',()=>{
    beforeEach(()=>{vi.stubEnv('SESSION_SECRET','synthetic-test-secret-not-used-in-production');vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-30T13:00:00Z'));});
    afterEach(()=>{vi.unstubAllEnvs();vi.useRealTimers();});
    it('requires the same active CRM identity, connection and tokens',()=>{
        const token=bindMailTokens(ctx,'access','refresh',connection);
        expect(validMailTokens(ctx,token,'access','refresh',connection)).toBe(true);
        expect(validMailTokens(ctx,token,undefined,'refresh',connection)).toBe(true);
        expect(validMailTokens(ctx,token,'access',undefined,connection)).toBe(true);
        expect(validMailTokens(ctx,token,undefined,undefined,connection)).toBe(false);
        expect(validMailTokens(ctx,token,'other','refresh',connection)).toBe(false);
        expect(validMailTokens(ctx,token,'access','other',connection)).toBe(false);
        expect(validMailTokens({...ctx,userId:'other'},token,'access','refresh',connection)).toBe(false);
        expect(validMailTokens({...ctx,organizationId:'other'},token,'access','refresh',connection)).toBe(false);
        expect(validMailTokens(ctx,undefined,'access','refresh',connection)).toBe(false);
        expect(validMailTokens(ctx,token,'access','refresh')).toBe(false);
        expect(validMailTokens(ctx,token,'access','refresh',newMailConnectionId())).toBe(false);
    });
    it('rejects modified and expired bindings',()=>{
        const token=bindMailTokens(ctx,'access','refresh',connection);
        expect(validMailTokens(ctx,token+'0','access','refresh',connection)).toBe(false);
        vi.advanceTimersByTime((MAIL_BINDING_TTL+1)*1000);
        expect(validMailTokens(ctx,token,'access','refresh',connection)).toBe(false);
    });
    it('requires a short-lived intent with current user and organization',()=>{
        const intent=createMailIntent(ctx);
        expect(validMailIntent(ctx,intent)).toBe(true);
        expect(validMailIntent({...ctx,organizationId:'other'},intent)).toBe(false);
        expect(validMailIntent({...ctx,userId:'other'},intent)).toBe(false);
        vi.advanceTimersByTime((MAIL_INTENT_TTL+1)*1000);
        expect(validMailIntent(ctx,intent)).toBe(false);
    });
    it('preserves the connection nonce across rotation, but not a disconnected browser',()=>{
        const old=bindMailTokens(ctx,'old','refresh',connection);
        const updated=bindMailTokens(ctx,'new','rotated',connection);
        expect(validMailTokens(ctx,old,'new','rotated',connection)).toBe(false);
        expect(validMailTokens(ctx,updated,'new','rotated',connection)).toBe(true);
        expect(validMailTokens(ctx,updated,'new','rotated',undefined)).toBe(false);
    });
});
