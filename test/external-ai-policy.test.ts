import { afterEach, describe, expect, it, vi } from 'vitest';
import { externalAiDenied, readAiInput, generateExternalJson, generateExternalPartsJson } from '../src/lib/external-ai-policy';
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

describe('bounded single provider request',()=>{
 const enable=()=>{vi.stubEnv('CRM_ALLOW_EXTERNAL_AI_FEATURES','assistant,product-extraction');vi.stubEnv('CRM_GEMINI_MODEL','gemini-configured');vi.stubEnv('GEMINI_API_KEY','synthetic');};
 it('rejects absent model, invalid model and output budget without fetching',async()=>{
  enable();const fetchMock=vi.fn();vi.stubGlobal('fetch',fetchMock);
  vi.stubEnv('CRM_GEMINI_MODEL','');await expect(generateExternalJson('assistant','QA',100)).rejects.toThrow();
  vi.stubEnv('CRM_GEMINI_MODEL','gemini-invalid/path');await expect(generateExternalJson('assistant','QA',100)).rejects.toThrow();
  vi.stubEnv('CRM_GEMINI_MODEL','gemini-configured');await expect(generateExternalJson('assistant','QA',4097)).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
 });
 it('rejects incomplete output, oversized streamed output and invalid JSON with no retries',async()=>{
  enable();const fetchMock=vi.fn();vi.stubGlobal('fetch',fetchMock);
  fetchMock.mockResolvedValueOnce(Response.json({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'{}'}]}}]}));await expect(generateExternalJson('assistant','QA',100)).rejects.toThrow();
  fetchMock.mockResolvedValueOnce(new Response('x'.repeat(100001)));await expect(generateExternalJson('assistant','QA',100)).rejects.toThrow();
  fetchMock.mockResolvedValueOnce(Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'not json'}]}}]}));await expect(generateExternalJson('assistant','QA',100)).rejects.toThrow();
  expect(fetchMock).toHaveBeenCalledTimes(3);
 });
 it('denies media in text-only features, unsupported media and excessive UTF-8 bytes',async()=>{
  enable();const fetchMock=vi.fn();vi.stubGlobal('fetch',fetchMock);
  await expect(generateExternalPartsJson('assistant',['QA',{inlineData:{data:'YWJj',mimeType:'image/png'}}],100)).rejects.toThrow();
  await expect(generateExternalPartsJson('product-extraction',['QA',{inlineData:{data:'YWJj',mimeType:'text/html'}}],100)).rejects.toThrow();
  await expect(generateExternalJson('assistant','á'.repeat(25001),100)).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
 });
 it('accepts only complete JSON output and excludes internal thought parts',async()=>{
  enable();const fetchMock=vi.fn().mockResolvedValueOnce(Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'private internal',thought:true},{text:'{"answer":'},{text:'"QA"}'}]}}]}));vi.stubGlobal('fetch',fetchMock);
  expect(await generateExternalJson('assistant','QA',100)).toEqual({answer:'QA'});expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url,options]=fetchMock.mock.calls[0];expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-configured:generateContent');expect(options.signal).toBeInstanceOf(AbortSignal);
  expect(JSON.parse(options.body).generationConfig).toEqual({responseMimeType:'application/json',candidateCount:1,maxOutputTokens:100});
 });
});
