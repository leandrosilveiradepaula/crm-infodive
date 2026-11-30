import { afterEach, describe, expect, it, vi } from 'vitest';
import { externalAiDenied, readAiInput, generateExternalJson } from '../src/lib/external-ai-policy';
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('external AI authorization boundary',()=>{
 it('denies by default and does not authorize substring matches',()=>{
  vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES','');
  expect(externalAiDenied('assistant')?.status).toBe(503);
  vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES','assistant-extra,proposal-content');
  expect(externalAiDenied('assistant')?.status).toBe(503);
  expect(externalAiDenied('proposal-content')).toBeNull();
 });
 it('enforces actual streamed input size',async()=>{
  await expect(readAiInput(new Request('http://localhost',{method:'POST',body:JSON.stringify({x:'a'.repeat(100)})}),20)).rejects.toThrow();
 });
 it('never invokes an external provider without authorization',async()=>{
  vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES','');const fetchMock=vi.fn();vi.stubGlobal('fetch',fetchMock);
  await expect(generateExternalJson('assistant','test',100)).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
 });
});
