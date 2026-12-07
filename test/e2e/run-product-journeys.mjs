// End-to-end product readiness; no mocks and no hosted services.
// Setup writes are explicitly labelled fixtures. Mutation proof must come
// through the actual Next.js UI/API and independent database readback.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {evaluateProductCoverage} from '../../scripts/lib/product-qa-coverage.mjs';

const env = process.env;
if (env.NEXT_PUBLIC_SUPABASE_URL !== 'http://127.0.0.1:54321' ||
    env.CRM_E2E_BASE_URL !== 'http://127.0.0.1:3000' ||
    env.CRM_E2E_TEST_TARGET !== 'isolated' || env.CRM_E2E_BACKEND_ISOLATED !== 'true' ||
    env.CRM_E2E_ENFORCE_PASS !== 'true' || !env.CRM_E2E_ACCOUNTS_FILE ||
    !env.SUPABASE_SERVICE_ROLE_KEY || !env.CRM_E2E_ARTIFACT_DIR ||
    (statSync(env.CRM_E2E_ACCOUNTS_FILE).mode & 0o077) !== 0) {
    throw new Error('PRODUCT_QA_UNSAFE_TARGET');
}
const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const accounts = JSON.parse(readFileSync(env.CRM_E2E_ACCOUNTS_FILE, 'utf8'));
const findAccount = email => accounts.find(a => a.email === email);
const adminAccount = findAccount('qa-admin@example.invalid');
const isolatedAccount = findAccount('qa-isolation@example.invalid');
if (accounts.length !== 4 || !adminAccount || !isolatedAccount) throw Error('PRODUCT_QA_AUTH_FIXTURES');
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const require = createRequire(import.meta.url);
const axe = readFileSync(env.CRM_QA_AXE_MIN_PATH || require.resolve('axe-core/axe.min.js'), 'utf8');
const { chromium } = await import(env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const browser = await chromium.launch({ headless: true, ...(env.CHROME_PATH ? { executablePath: env.CHROME_PATH } : {}) });
const evidence = resolve(env.CRM_E2E_ARTIFACT_DIR, 'product-readiness');
await mkdir(evidence, { recursive: true });
const result = { candidateSha: sha, target: 'local-isolated', checks: [], failures: [],
    fixtureMode: 'QA schema plus exact checked-in RPCs; not full migration replay',
    untested: ['production deployment', 'external services', 'full migration replay', 'all create/update/delete permutations'] };
const suffix = randomBytes(3).toString('hex');
const companyName = 'Empresa Jornada ' + suffix;
const contactName = 'Contato Jornada ' + suffix;
const leadCompany = 'Prospect Jornada ' + suffix;
const dealName = 'Oportunidade Jornada ' + suffix;
const activityName = 'Atividade Jornada ' + suffix;
const draftTitle = 'Proposta Jornada ' + suffix;
const publicTitle = 'Proposta Pública Fictícia';
const base = env.CRM_E2E_BASE_URL;
const devices = [{ name:'desktop',width:1440,height:960 }, {name:'tablet',width:768,height:1024}, {name:'mobile',width:390,height:844}];
const token = () => randomBytes(16).toString('hex');
function check(ok, code) { if (!ok) throw new Error('PRODUCT_QA_' + code); }

// ThemeCurrencyInput interprets digits as cents, not reais. Use the same
// explicit integer-cent fixture for the input and the independent DB assertion.
async function fillEstimatedDealValue(modal, cents, code) {
    check(Number.isSafeInteger(cents)&&cents>=0,code+'_INVALID_CENTS');
    const field=modal.locator('#value');
    await field.fill(String(cents));
    const rendered=await field.inputValue();
    check(Number(rendered.replace(/\D/g,''))===cents,code+'_MASKED_VALUE');
    return cents/100;
}
function read(response, code) { check(!response.error, code); return response.data; }
async function one(query, code) { const data = read(await query.maybeSingle(), code); check(data, code); return data; }
async function persisted(makeQuery, code) {
    for (let i=0; i<25; i++) {
        const response = await makeQuery().maybeSingle();
        check(!response.error, code + '_QUERY');
        if (response.data) return response.data;
        await new Promise(resolve => setTimeout(resolve, 400));
    }
    throw Error('PRODUCT_QA_' + code + '_NOT_PERSISTED');
}
async function scenario(name, fn) {
    try {
        const details = await fn();
        result.checks.push({ name, status:'passed', ...(details || {}) });
        console.log('CRM_PRODUCT_QA_PASS=' + name);
    } catch (error) {
        const code = error instanceof Error ? error.message.match(/^PRODUCT_QA_[A-Z0-9_]+/)?.[0] : null;
        const failure = { name, status:'failed', code: code || (error?.name === 'TimeoutError' ? 'TIMEOUT' : 'ASSERTION_OR_RUNTIME') };
        result.failures.push(failure); result.checks.push(failure);
        console.error('CRM_PRODUCT_QA_FAIL=' + JSON.stringify(failure));
    } finally {
        await writeFile(resolve(evidence,'results.json'), JSON.stringify(result,null,2) + '\n');
    }
}
async function go(page, path) {
    const response = await page.goto(base + path, { waitUntil:'networkidle' });
    check(response && response.ok(), 'PAGE_HTTP');
    check(new URL(page.url()).origin === base && !new URL(page.url()).pathname.startsWith('/login'), 'UNEXPECTED_LOGIN');
}
async function login(page, account) {
    await page.goto(base + '/login', { waitUntil:'networkidle' });
    await page.locator('input[name="email"]').fill(account.email);
    await page.locator('input[name="password"]').fill(account.password);
    await page.getByRole('button', { name:'Entrar no Sistema' }).click();
    await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout:20000 });
}
async function capture(page,name) {
    // Never capture the login form, credentials or live data.
    check(!new URL(page.url()).pathname.startsWith('/login'), 'CAPTURE_LOGIN');
    await page.screenshot({ path:resolve(evidence,name+'.png'), fullPage:true });
}
async function audit(page,name) {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    await capture(page,name);
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
    check(fits,'DOCUMENT_OVERFLOW');
    if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({content:axe});
    const report = await page.evaluate(async () => {
        window.axe.reset();
        const a = await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}});
        // Record only bounded, synthetic-safe diagnostics, never text, HTML,
        // raw selectors, credentials, tokens, or user records.
        const color = value => typeof value === 'string' &&
            /^(?:#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla|lab|lch|oklab|oklch)\([0-9 .,%/+-]+\))$/i.test(value)
            ? value : null;
        const summarize = rule => ({rule:rule.id,count:rule.nodes.length,samples:rule.nodes.slice(0,6).map(node=>{
            let el = null;
            try { if(typeof node.target[0] === 'string') el=document.querySelector(node.target[0]); } catch {}
            if(!el) return {resolved:false};
            const style=getComputedStyle(el), bounds=el.getBoundingClientRect();
            const region = el.closest('[data-slot="proposal-editor"],[data-slot="public-proposal"],[data-slot="customer-portal"]')?.getAttribute('data-slot') || 'other';
            const checks=[...node.any,...node.all,...node.none].filter(c=>c.data && typeof c.data==='object');
            return {resolved:true,region,tag:el.tagName.toLowerCase(),bounds:[bounds.x,bounds.y,bounds.width,bounds.height].map(Math.round),
                foreground:color(style.color),background:color(style.backgroundColor),opacity:Number(style.opacity),
                contrast:checks.slice(0,4).map(c=>({fg:color(c.data.fgColor),bg:color(c.data.bgColor),ratio:Number.isFinite(c.data.contrastRatio)?c.data.contrastRatio:null}))};
        })});
        return { violations:a.violations.map(summarize), incomplete:a.incomplete.map(summarize) };
    });
    if (report.violations.length || report.incomplete.length) {
        result.failures.push({name,kind:'axe',...report});
        console.error('CRM_PRODUCT_QA_AXE_DETAIL='+JSON.stringify({name,...report}));
        throw new Error('PRODUCT_QA_AXE_FINDINGS');
    }
}
async function assertEditorPrimaryButton(page) {
    const button = page.getByRole('button', { name: 'Gerar PDF', exact: true });
    await button.waitFor({ state: 'visible' });
    check(await button.isEnabled(), 'EDITOR_PRIMARY_DISABLED');
    await page.mouse.move(1, 1);
    // Wait for any hover/colour transition before comparing computed styles.
    await page.waitForTimeout(250);
    const proof = await button.evaluate(element => {
        const probe = document.createElement('span');
        probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;color:var(--primary-foreground);background-color:var(--primary)';
        element.appendChild(probe);
        try {
            const actual = getComputedStyle(element);
            const expected = getComputedStyle(probe);
            return {
                variant: element.getAttribute('data-variant') === 'default',
                foregroundMatches: actual.color === expected.color,
                backgroundMatches: actual.backgroundColor === expected.backgroundColor
            };
        } finally {
            probe.remove();
        }
    });
    check(proof.variant && proof.foregroundMatches && proof.backgroundMatches, 'EDITOR_PRIMARY_TOKEN_PAIR');
    return proof;
}
async function theme(page, wanted, authenticated) {
    if (authenticated) {
        if (await page.locator('html').evaluate(n=>n.classList.contains('dark')) !== (wanted==='dark'))
            await page.getByTitle('Alternar Tema').click();
        await page.waitForFunction(dark=>document.documentElement.classList.contains('dark')===dark,wanted==='dark');
    } else {
        // Public routes have no theme switch. This is a visual-only CSS
        // exercise, not a persisted preference or an authentication bypass.
        await page.locator('html').evaluate((n,dark)=>n.classList.toggle('dark',dark),wanted==='dark');
    }
    await page.waitForTimeout(900);
}
const contexts = [];
async function newPage() {
    const ctx = await browser.newContext({viewport:{width:1440,height:960}});
    contexts.push(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('dialog', d => d.dismiss());
    // The isolated test must not call external AI, mail, CRM or other services.
    await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        return ['http:','https:'].includes(url.protocol) &&
            !['http://127.0.0.1:3000','http://127.0.0.1:54321'].includes(url.origin)
            ? route.abort() : route.continue();
    });
    return page;
}
let page, external, other, org, otherOrg, seedDeal, foreignDeal, company, contact, createdDeal, activity, draft, room, emptyRoom, inactiveRoom, sentProposal, originalDraft, order;
try {
    await scenario('synthetic-fixture-boundaries', async () => {
        const admin = await one(db.from('profiles').select('id,organization_id').eq('email',adminAccount.email),'ADMIN');
        const isolated = await one(db.from('profiles').select('id,organization_id').eq('email',isolatedAccount.email),'ISOLATED');
        org=admin.organization_id; otherOrg=isolated.organization_id;
        check(org!==otherOrg,'TENANTS_NOT_ISOLATED');
        seedDeal=await one(db.from('deals').select('*').eq('organization_id',org).eq('title','Oportunidade Fictícia Servidores'),'SEED_DEAL');
        foreignDeal=await one(db.from('deals').select('id,title').eq('organization_id',otherOrg).eq('title','Oportunidade Controle Isolamento'),'FOREIGN_DEAL');
        originalDraft=await one(db.from('proposals').select('id,public_token,status').eq('deal_id',seedDeal.id).eq('organization_id',org).eq('status','draft'),'ORIGINAL_DRAFT');
        check(originalDraft.public_token && originalDraft.status==='draft','DRAFT_TOKEN');
        const products=read(await db.from('deal_products').select('*').eq('deal_id',seedDeal.id).eq('organization_id',org),'PRODUCTS');
        check(products.length>0,'PRODUCT_FIXTURES_EMPTY');
        for(const p of products) read(await db.from('deal_products').update({unit_price:p.price}).eq('id',p.id).eq('organization_id',org),'FIXTURE_UNIT_PRICE');
        const price=products.reduce((sum,p)=>sum+Number(p.price)*Number(p.quantity),0);
        const emptyDeal=read(await db.from('deals').insert({organization_id:org,title:'Oportunidade Fictícia Sem Itens',company:'Cliente Fictício Sem Itens',stage:'qualification',value:0}).select('id').single(),'EMPTY_DEAL');
        const createRoom=async (id,active)=>read(await db.from('deal_rooms').insert({organization_id:org,deal_id:id,access_token:token(),is_active:active}).select('id,access_token').single(),'ROOM');
        room=await createRoom(seedDeal.id,true); emptyRoom=await createRoom(emptyDeal.id,true); inactiveRoom=await createRoom(seedDeal.id,false);
        sentProposal=read(await db.from('proposals').insert({
            organization_id:org,deal_id:seedDeal.id,title:publicTitle,number:'QA-PUBLIC',status:'sent',
            public_token:token(),allow_signature:false,version:1,total:price,subtotal:price,discount:0,
            company_name:seedDeal.company,products_json:products.map(p=>({...p,unit_price:p.price})),
            content_json:{activeSections:['cover','custom_notes'],config:{template:'executivo'},editableTexts:{proposalTitle:publicTitle,customNotesTitle:'Notas QA',customNotesContent:'Conteúdo público fictício'}}
        }).select('id,public_token').single(),'SENT_PROPOSAL');
        order=await one(db.from('sales_orders').select('id,total_value').eq('organization_id',org).eq('deal_id',seedDeal.id),'ORDER');
        read(await db.from('sales_orders').update({status:'nf_emitida',billed_at:new Date().toISOString()}).eq('id',order.id).eq('organization_id',org),'ORDER_FIXTURE');
        return { tenants:2,publicFixtures:4,realRpcDefinitions:3,fixturePrice:price };
    });
    await scenario('authenticate-administrator',async()=>{ page=await newPage(); await login(page,adminAccount); });
    await scenario('operational-readiness-and-authorization',async()=>{
        check(page,'DEPENDENCY');
        const response=await page.request.get(base+'/api/health');
        check(response.status()===200,'HEALTH_HTTP');
        const body=await response.json();
        check(body.status==='ready'&&body.checks?.database==='ok'&&body.checks?.pipeline==='ok','HEALTH_PROBES');
        check(Object.keys(body).sort().join(',')==='checks,status'&&Object.keys(body.checks).sort().join(',')==='database,pipeline','HEALTH_PROJECTION');
        const id=response.headers()['x-crm-request-id'];
        check(/^[0-9a-f-]{36}$/.test(id||'')&&response.headers()['cache-control']?.includes('no-store'),'HEALTH_METADATA');
        const seller=await newPage(), account=findAccount('qa-sales@example.invalid');
        check(account,'HEALTH_SELLER_FIXTURE');
        await login(seller,account);
        const denied=await seller.request.get(base+'/api/health');
        check(denied.status()===403&&(await denied.json()).error==='Acesso negado.','HEALTH_ROLE_DENIED');
        check(denied.headers()['x-crm-request-id']!==id,'HEALTH_REQUEST_ID');
        const anonymous=await newPage();
        const unauthenticated=await anonymous.request.get(base+'/api/health');
        check(unauthenticated.status()===401,'HEALTH_ANONYMOUS_DENIED');
    });
    await scenario('audit-history-authorized-filtered-stable-pagination',async()=>{
        check(page&&org&&otherOrg,'AUDIT_DEPENDENCY');
        const term='qa.audit_%'+suffix;
        const at=new Date(Date.now()-86400000).toISOString();
        const oldAt=new Date(Date.now()-120*86400000).toISOString();
        const seed=read(await db.from('audit_logs').insert(Array.from({length:53},()=>({organization_id:org,user_name:'QA Audit',action:term,category:'security',details:'Registro sintético',ip_address:'0.0.0.0',created_at:at}))).select('id'),'AUDIT_FIXTURES');
        read(await db.from('audit_logs').insert([
            {organization_id:org,user_name:'QA Audit',action:term,category:'auth',created_at:at},
            {organization_id:org,user_name:'QA Audit',action:term,category:'security',created_at:oldAt},
            {organization_id:otherOrg,user_name:'Foreign Audit',action:term,category:'security',created_at:at},
            {organization_id:org,user_name:'QA Audit',action:term.replace('_','Z').replace('%','Z'),category:'security',created_at:at},
        ]),'AUDIT_OTHER_FIXTURES');
        await go(page,'/settings');await page.getByRole('tab',{name:'Auditoria',exact:true}).click();
        const list=page.locator('[data-audit-id]');
        const ids=()=>list.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-audit-id')));
        const search=page.getByLabel('Buscar por usuário ou ação'),category=page.getByLabel('Categoria da auditoria'),period=page.getByLabel('Período da auditoria');
        const apply=()=>page.getByRole('button',{name:'Filtrar',exact:true}).click();
        await search.fill(term);await category.selectOption('security');await period.selectOption('30');await apply();
        await page.getByText('Página 1 · 50 registros exibidos',{exact:true}).waitFor();
        const ordered=seed.map(row=>row.id).sort().reverse();
        check(JSON.stringify(await ids())===JSON.stringify(ordered.slice(0,50)),'AUDIT_PAGE_ONE');
        await page.getByText('IP: Não registrado',{exact:true}).first().waitFor();
        await page.getByRole('button',{name:'Próxima',exact:true}).click();
        await page.getByText('Página 2 · 3 registros exibidos',{exact:true}).waitFor();
        check(JSON.stringify(await ids())===JSON.stringify(ordered.slice(50)),'AUDIT_PAGE_TWO');
        check(await page.getByRole('button',{name:'Próxima',exact:true}).isDisabled(),'AUDIT_FINAL_PAGE');
        await page.getByRole('button',{name:'Anterior',exact:true}).click();
        await page.getByText('Página 1 · 50 registros exibidos',{exact:true}).waitFor();
        check(JSON.stringify(await ids())===JSON.stringify(ordered.slice(0,50)),'AUDIT_PREVIOUS_PAGE');
        await category.selectOption('auth');await apply();
        await page.getByText('Página 1 · 1 registros exibidos',{exact:true}).waitFor();
        const originalViewport=page.viewportSize();const originalTheme=await page.locator('html').evaluate(el=>el.classList.contains('dark')?'dark':'light');
        try {
            for (const device of devices) for(const wanted of ['light','dark']) {
                await page.setViewportSize({width:device.width,height:device.height});await theme(page,wanted,true);
                await audit(page,'journey-audit-history-'+device.name+'-'+wanted);
            }
        } finally {if(originalViewport)await page.setViewportSize(originalViewport);await theme(page,originalTheme,true);}
        await period.selectOption('all');await category.selectOption('security');await apply();
        await page.getByText('Página 1 · 50 registros exibidos',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Próxima',exact:true}).click();
        await page.getByText('Página 2 · 4 registros exibidos',{exact:true}).waitFor();
        await search.fill('no-such-audit-'+suffix);await apply();
        await page.getByText('Nenhum registro corresponde aos filtros.',{exact:true}).waitFor();
        check(await list.count()===0,'AUDIT_TRUE_EMPTY');
        const seller=findAccount('qa-sales@example.invalid');check(seller,'AUDIT_SELLER_FIXTURE');
        const anonKey=env.NEXT_PUBLIC_SUPABASE_ANON_KEY;check(anonKey,'AUDIT_ANON_KEY');
        const client=createClient(env.NEXT_PUBLIC_SUPABASE_URL,anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
        const signed=await client.auth.signInWithPassword({email:seller.email,password:seller.password});check(!signed.error&&signed.data.user,'AUDIT_REAL_AUTH');
        const direct=await client.from('audit_logs').select('id').limit(1);check(!!direct.error&&direct.error.code==='42501','AUDIT_DIRECT_DENIED');
        const rpcDenied=await client.rpc('crm_read_audit_history',{p_org:org,p_actor:signed.data.user.id,p_period:'30',p_category:'all',p_search:'',p_as_of:null,p_before_at:null,p_before_id:null});
        check(!!rpcDenied.error,'AUDIT_BROWSER_RPC_DENIED');
        await client.auth.signOut();
        return {records:53,older:1,isolated:true,viewports:6};
    });
    await scenario('configure-pipeline-order-and-apply-to-board',async()=>{
        check(page&&org&&seedDeal,'DEPENDENCY');
        const baseline=['qualification','proposal','negotiation','won','lost'];
        const changed=['proposal','qualification','negotiation','won','lost'];
        const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const readOrder=async()=>page.locator('[data-pipeline-stage-id]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-pipeline-stage-id')));
        const boardOrder=async()=>page.locator('[data-qa-stage]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-qa-stage')));
        const actor=await one(db.from('profiles').select('id').eq('email',adminAccount.email).eq('organization_id',org),'PIPELINE_AUDIT_ACTOR');
        const auditCount=async()=>{
            const receipt=await db.from('audit_logs').select('id',{count:'exact',head:true})
                .eq('organization_id',org).eq('user_name',actor.id)
                .eq('action','admin.pipeline.save.authorized_attempt').eq('category','security');
            check(!receipt.error&&Number.isSafeInteger(receipt.count),'PIPELINE_AUDIT_QUERY');
            return receipt.count;
        };
        const step=async(code,fn)=>{
            try{return await fn();}catch(error){
                if(error?.name==='TimeoutError')throw Error('PRODUCT_QA_'+code+'_TIMEOUT');
                throw error;
            }
        };
        const settings=async()=>{
            await go(page,'/settings');
            await step('PIPELINE_TAB',()=>page.getByRole('tab',{name:'Funil',exact:true}).click());
            await step('PIPELINE_LOAD',()=>page.getByRole('list',{name:'Ordem das etapas'}).waitFor());
        };
        const save=async(expected,previousRevision)=>{
            const before=await auditCount();
            const button=page.getByRole('button',{name:'Salvar ordem',exact:true});
            check(await button.isEnabled(),'PIPELINE_SAVE_DISABLED');
            await step('PIPELINE_SAVE_CLICK',()=>button.click());
            await step('PIPELINE_SAVE_CONFIRMATION',()=>page.getByText('Ordem do funil salva.',{exact:true}).waitFor());
            check(await button.isDisabled(),'PIPELINE_SAVE_RECEIPT');
            const config=await one(db.from('app_settings').select('value').eq('organization_id',org).eq('key','pipeline_order_v1'),'PIPELINE_CONFIG');
            check(equal(config.value.order,expected)&&typeof config.value.revision==='string'&&config.value.revision!==previousRevision,'PIPELINE_PERSISTED_ORDER');
            check(await auditCount()===before+1,'PIPELINE_AUDIT_RECEIPT');
            return config.value.revision;
        };
        try{
            await settings(); check(equal(await readOrder(),baseline),'PIPELINE_INITIAL_ORDER');
            await capture(page,'journey-pipeline-settings-initial');
            await step('PIPELINE_MOVE_UP',()=>page.getByRole('button',{name:'Mover Proposta para cima',exact:true}).click());
            check(equal(await readOrder(),changed),'PIPELINE_DIRTY_ORDER');
            await capture(page,'journey-pipeline-settings-dirty');
            const revision=await save(changed,null);
            await capture(page,'journey-pipeline-settings-saved');
            await go(page,'/pipeline'); await step('PIPELINE_BOARD_LOAD',()=>page.locator('[data-qa-stage]').first().waitFor());
            check(equal(await boardOrder(),changed),'PIPELINE_BOARD_ORDER');
            await capture(page,'journey-pipeline-custom-order');
            const deal=await one(db.from('deals').select('stage').eq('organization_id',org).eq('id',seedDeal.id),'PIPELINE_UNCHANGED_DEAL');
            check(deal.stage===seedDeal.stage,'PIPELINE_BUSINESS_STAGE_PRESERVED');
            await settings(); check(equal(await readOrder(),changed),'PIPELINE_REOPEN_ORDER');
            await step('PIPELINE_MOVE_DOWN',()=>page.getByRole('button',{name:'Mover Proposta para baixo',exact:true}).click());
            await save(baseline,revision);
            await go(page,'/pipeline'); await step('PIPELINE_RESTORED_BOARD_LOAD',()=>page.locator('[data-qa-stage]').first().waitFor());
            check(equal(await boardOrder(),baseline),'PIPELINE_RESTORE_ORDER');
            await capture(page,'journey-pipeline-restored-order');
        }catch(error){
            try{await capture(page,'journey-pipeline-failure');}catch{}
            throw error;
        }
    });
    await scenario('catalog-form-receipts-and-role-boundaries',async()=>{
        check(page&&org,'DEPENDENCY');
        const sku='QA-CAT-'+suffix, name='Produto Catálogo '+suffix, changed='Produto Revisado '+suffix;
        await go(page,'/products');
        await page.getByRole('button',{name:'Novo Produto',exact:true}).click();
        const modal=page.getByRole('dialog').last();
        await modal.getByRole('textbox',{name:'Nome do Produto',exact:true}).fill(name);
        await modal.getByRole('textbox',{name:'SKU / Part Number',exact:true}).fill(sku);
        await modal.getByRole('button',{name:'Criar Produto',exact:true}).click();
        await modal.getByRole('alert').filter({hasText:'Campos do produto inválidos.'}).waitFor({state:'visible'});
        check(await modal.getByRole('textbox',{name:'Nome do Produto',exact:true}).inputValue()===name,'CATALOG_FAILED_DRAFT_PRESERVED');
        check(read(await db.from('products').select('id').eq('organization_id',org).eq('sku',sku),'CATALOG_REJECTED_READBACK').length===0,'CATALOG_REJECTED_WRITE');
        await capture(page,'journey-catalog-invalid-draft');
        await modal.getByRole('combobox',{name:'Fabricante',exact:true}).click();
        await page.getByRole('option',{name:'+ Novo Fabricante',exact:true}).click();
        await modal.getByPlaceholder('Novo fabricante...').fill('Fabricante Sintético');
        await modal.getByRole('button',{name:'Criar Produto',exact:true}).click();
        const product=await persisted(()=>db.from('products').select('id,name,sku,organization_id').eq('organization_id',org).eq('sku',sku),'CATALOG_CREATED');
        await go(page,'/products');
        const row=page.getByRole('row').filter({hasText:sku});
        await row.getByRole('button',{name:'Ações do produto '+product.name,exact:true}).click();
        await page.getByRole('menuitem',{name:'Editar produto '+product.name,exact:true}).click();
        await page.getByRole('dialog').last().getByRole('textbox',{name:'Nome do Produto',exact:true}).fill(changed);
        await page.getByRole('dialog').last().getByRole('button',{name:'Salvar Alterações',exact:true}).click();
        const saved=await persisted(()=>db.from('products').select('id,name').eq('organization_id',org).eq('id',product.id).ilike('name',changed),'CATALOG_EDITED');
        await go(page,'/products');
        await page.getByRole('row').filter({hasText:sku}).getByText(saved.name,{exact:true}).waitFor();
        const managerAccount=findAccount('qa-manager@example.invalid');
        check(managerAccount,'CATALOG_MANAGER_FIXTURE');
        const manager=await newPage();await login(manager,managerAccount);await go(manager,'/products');
        const visible=manager.getByRole('row').filter({hasText:sku});
        await visible.waitFor();
        check(await manager.getByRole('button',{name:'Novo Produto',exact:true}).count()===0&&
            await visible.getByRole('button',{name:'Ações do produto '+saved.name,exact:true}).count()===0,'CATALOG_MANAGER_READ_ONLY');
        await capture(manager,'journey-catalog-read-only');
        await go(page,'/products');
        await capture(page,'journey-catalog-saved');
    });
    await scenario('supplier-price-list-preview-confirm-history',async()=>{
        check(page&&org,'DEPENDENCY');
        const sku='QA-PL-'+suffix, listName='Tabela fornecedor '+suffix;
        const product=await one(db.from('products').insert({organization_id:org,sku,name:'Produto existente',brand:'QA Vendor',category:'Hardware',price:123}).select('id'),'PRICE_LIST_FIXTURE');
        const newSku=sku+'-NEW';
        await go(page,'/price-lists');
        await page.getByRole('button',{name:'Importar tabela',exact:true}).click();
        await page.getByLabel('Nome da tabela',{exact:true}).fill(listName);
        await page.getByLabel('Fabricante',{exact:true}).fill('QA Vendor');
        await page.getByLabel('Moeda dos custos').selectOption('USD');
        await page.getByLabel('Formato dos números').selectOption('pt-BR');
        await page.getByLabel('Criar SKUs ausentes no catálogo (sem preço de venda)').check();
        const selectFile=async amount=>{
            await page.getByLabel('Arquivo de preços').setInputFiles({name:'supplier.csv',mimeType:'text/csv',buffer:Buffer.from('SKU;Nome;Categoria;Custo\n'+sku+';Produto fornecedor;Hardware;'+amount+'\n'+newSku+';Novo produto;Hardware;123,45\n')});
            await page.getByRole('button',{name:'Ler planilha'}).click();
            await page.getByLabel('SKU / Part Number',{exact:true}).selectOption('0');
            await page.getByLabel('Nome do produto',{exact:true}).selectOption('1');
            await page.getByLabel('Categoria',{exact:true}).selectOption('2');
            await page.getByLabel('Custo unitário',{exact:true}).selectOption('3');
        };
        await selectFile('inválido');await page.getByRole('button',{name:'Gerar prévia'}).click();
        await page.getByRole('alert').filter({hasText:'Linha 2'}).waitFor();
        check(await page.getByLabel('Nome da tabela',{exact:true}).inputValue()===listName,'PRICE_LIST_DRAFT_PRESERVED');
        check(read(await db.from('crm_price_list_batches').select('id').eq('organization_id',org).eq('name',listName),'PRICE_LIST_REJECTED').length===0,'PRICE_LIST_INVALID_NO_WRITE');
        await capture(page,'journey-price-list-invalid');
        await selectFile('12,50');await page.getByRole('button',{name:'Gerar prévia'}).click();
        await page.getByRole('region',{name:'Prévia da importação'}).waitFor();
        check(read(await db.from('crm_price_list_batches').select('id').eq('organization_id',org).eq('name',listName),'PRICE_LIST_PREVIEW').length===0,'PRICE_LIST_PREVIEW_NO_WRITE');
        const auditPriceListLayouts=async(label,expectedCount)=>{
            const originalViewport=page.viewportSize();
            const originalTheme=await page.locator('html').evaluate(n=>n.classList.contains('dark'))?'dark':'light';
            try {
                for(const device of [{width:390,height:844},{width:768,height:1024},{width:1440,height:960}]){
                    await page.setViewportSize(device);
                    for(const wanted of ['light','dark']){
                        await theme(page,wanted,true);
                        const mobile=device.width<1280;
                        const visible=page.locator(mobile?'[data-slot="price-list-mobile-records"]:visible':'[data-slot="price-list-desktop-table"]:visible');
                        const hidden=page.locator(mobile?'[data-slot="price-list-desktop-table"]:visible':'[data-slot="price-list-mobile-records"]:visible');
                        check(await visible.count()===expectedCount&&await hidden.count()===0,'PRICE_LIST_RESPONSIVE_RECORDS');
                        check(await visible.evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)),'PRICE_LIST_RECORDS_OVERFLOW');
                        await audit(page,label+'-'+device.width+'-'+wanted);
                    }
                }
            } finally {
                if(originalViewport)await page.setViewportSize(originalViewport);
                await theme(page,originalTheme,true);
            }
        };
        await auditPriceListLayouts('journey-price-list-preview',1);
        await page.getByRole('button',{name:'Confirmar importação',exact:true}).click();
        await page.getByRole('status').filter({hasText:'Importação confirmada: 2 itens'}).waitFor();
        const batch=await persisted(()=>db.from('crm_price_list_batches').select('id,currency,total_products,created_products').eq('organization_id',org).eq('name',listName),'PRICE_LIST_BATCH');
        check(batch.currency==='USD'&&batch.total_products===2&&batch.created_products===1,'PRICE_LIST_BATCH_RECEIPT');
        const committedActor=await one(db.from('profiles').select('id').eq('email',adminAccount.email).eq('organization_id',org),'PRICE_LIST_AUDIT_ACTOR');
        const committedAudit=await db.from('audit_logs').select('id',{count:'exact',head:true})
            .eq('organization_id',org).eq('user_name',committedActor.id).eq('category','security')
            .eq('action','admin.products.pricelist.update.committed').eq('details','batch='+batch.id);
        check(!committedAudit.error&&committedAudit.count===1,'PRICE_LIST_COMMITTED_AUDIT');
        const items=read(await db.from('crm_price_list_items').select('sku,amount,product_id').eq('organization_id',org).eq('batch_id',batch.id),'PRICE_LIST_ITEMS');
        check(items.length===2&&items.some(x=>x.sku===sku&&Number(x.amount)===12.5&&x.product_id===product.id),'PRICE_LIST_ITEM_RECEIPTS');
        const existing=await one(db.from('products').select('name,price').eq('id',product.id).eq('organization_id',org),'PRICE_LIST_EXISTING_READBACK');
        check(existing.name==='Produto existente'&&Number(existing.price)===123,'PRICE_LIST_LEGACY_PRICE_PRESERVED');
        const created=await one(db.from('products').select('id,brand,category').eq('organization_id',org).eq('sku',newSku),'PRICE_LIST_NEW_PRODUCT');
        check(created.brand==='QA Vendor'&&created.category==='Hardware','PRICE_LIST_NEW_METADATA');
        await go(page,'/price-lists');await page.getByRole('button',{name:'Ações da tabela '+listName,exact:true}).click();
        await page.getByRole('menuitem',{name:'Ver itens '+listName,exact:true}).click();
        await page.getByRole('heading',{name:'Itens: '+listName,exact:true}).waitFor();
        await auditPriceListLayouts('journey-price-list-history',2);
        const managerAccount=findAccount('qa-manager@example.invalid');check(managerAccount,'PRICE_LIST_MANAGER_FIXTURE');
        const manager=await newPage();await login(manager,managerAccount);await go(manager,'/price-lists');
        await manager.getByRole('heading',{name:'Importação restrita'}).waitFor();
        check(await manager.getByRole('button',{name:'Importar tabela',exact:true}).count()===0,'PRICE_LIST_MANAGER_DENIED');
        await capture(manager,'journey-price-list-role-boundary');
    });
    await scenario('supplier-list-catalog-only-and-mixed-costs',async()=>{
        check(page&&org,'DEPENDENCY');
        const existingSku='QA-PL-'+suffix,newSku=existingSku+'-CAT';
        const catalogName='Cadastro fornecedor '+suffix,mixedName='Tabela mista '+suffix;
        const importFile=async(name,mode,source,withCosts)=>{
            await go(page,'/price-lists');
            await page.getByRole('button',{name:'Importar tabela',exact:true}).click();
            await page.getByLabel('Nome da tabela',{exact:true}).fill(name);
            await page.getByLabel('Fabricante',{exact:true}).fill('QA Vendor');
            await page.getByLabel('Tipo de importação').selectOption(mode);
            if(withCosts){
                await page.getByLabel('Moeda dos custos').selectOption('BRL');
                await page.getByLabel('Formato dos números').selectOption('pt-BR');
            }else{
                check(await page.getByLabel('Moeda dos custos').count()===0,'CATALOG_CURRENCY_NOT_REQUIRED');
                check(await page.getByLabel('Formato dos números').count()===0,'CATALOG_LOCALE_NOT_REQUIRED');
            }
            await page.getByLabel('Criar SKUs ausentes no catálogo (sem preço de venda)').check();
            await page.getByLabel('Arquivo de preços').setInputFiles({name:'catalog.csv',mimeType:'text/csv',buffer:Buffer.from(source)});
            await page.getByRole('button',{name:'Ler planilha'}).click();
            await page.getByLabel('SKU / Part Number',{exact:true}).selectOption('0');
            await page.getByLabel('Nome do produto',{exact:true}).selectOption('1');
            await page.getByLabel('Categoria',{exact:true}).selectOption('2');
            if(withCosts)await page.getByLabel('Custo unitário',{exact:true}).selectOption('3');
            else check(await page.getByLabel('Custo unitário',{exact:true}).count()===0,'CATALOG_COST_MAPPING_NOT_REQUIRED');
            await page.getByRole('button',{name:'Gerar prévia'}).click();
            const preview=page.getByRole('region',{name:'Prévia da importação'});
            await preview.waitFor();
            check(await preview.locator('[data-slot="price-list-mobile-records"]:visible, [data-slot="price-list-desktop-table"]:visible').getByText('Não informado',{exact:true}).first().isVisible(),'MISSING_COST_DISPLAY');
            await audit(page,'journey-price-list-'+mode+'-preview');
            await page.getByRole('button',{name:'Confirmar importação',exact:true}).click();
            await page.getByRole('status').filter({hasText:'Importação confirmada: 2 itens'}).waitFor();
            const batch=await persisted(()=>db.from('crm_price_list_batches').select('id,currency,total_products,created_products').eq('organization_id',org).eq('name',name),'OPTIONAL_COST_BATCH');
            const actor=await one(db.from('profiles').select('id').eq('email',adminAccount.email).eq('organization_id',org),'OPTIONAL_COST_AUDIT_ACTOR');
            const committed=await db.from('audit_logs').select('id',{count:'exact',head:true}).eq('organization_id',org)
                .eq('user_name',actor.id).eq('category','security').eq('action','admin.products.pricelist.update.committed').eq('details','batch='+batch.id);
            check(!committed.error&&committed.count===1,'OPTIONAL_COST_COMMITTED_AUDIT');
            return batch;
        };
        const catalog=await importFile(catalogName,'catalog','SKU;Nome;Categoria\n'+existingSku+';Produto existente;Hardware\n'+newSku+';Produto cadastral;Hardware\n',false);
        check(catalog.currency===null&&catalog.created_products===1&&catalog.total_products===2,'CATALOG_BATCH_RECEIPT');
        const catalogRows=read(await db.from('crm_price_list_items').select('sku,amount').eq('organization_id',org).eq('batch_id',catalog.id),'CATALOG_ITEMS');
        check(catalogRows.length===2&&catalogRows.every(r=>r.amount===null),'CATALOG_NULL_AMOUNTS');
        const newProduct=await one(db.from('products').select('id,cost,price').eq('organization_id',org).eq('sku',newSku),'CATALOG_PRODUCT');
        check(newProduct.cost===null&&newProduct.price===null,'CATALOG_PRODUCT_NO_FAKE_ZERO');
        const previous=await one(db.from('products').select('price').eq('organization_id',org).eq('sku',existingSku),'CATALOG_EXISTING');
        check(Number(previous.price)===123,'CATALOG_PRIOR_PRICE_PRESERVED');
        const mixed=await importFile(mixedName,'cost','SKU;Nome;Categoria;Custo\n'+existingSku+';Produto existente;Hardware;12,50\n'+newSku+';Produto cadastral;Hardware;\n',true);
        check(mixed.currency==='BRL'&&mixed.created_products===0,'MIXED_BATCH_RECEIPT');
        const mixedRows=read(await db.from('crm_price_list_items').select('sku,amount').eq('organization_id',org).eq('batch_id',mixed.id),'MIXED_ITEMS');
        check(mixedRows.length===2&&mixedRows.some(r=>r.sku===newSku&&r.amount===null)&&mixedRows.some(r=>r.sku===existingSku&&Number(r.amount)===12.5),'MIXED_AMOUNT_RECEIPT');
        const priced=await one(db.from('crm_price_list_batches').select('id').eq('organization_id',org).eq('name','Tabela fornecedor '+suffix),'PRIOR_PRICED_BATCH');
        const oldRows=read(await db.from('crm_price_list_items').select('sku,amount').eq('organization_id',org).eq('batch_id',priced.id),'PRIOR_PRICED_ITEMS');
        check(oldRows.some(r=>r.sku===existingSku&&Number(r.amount)===12.5),'PRIOR_COST_HISTORY_PRESERVED');
        await go(page,'/price-lists');
        await page.getByRole('button',{name:'Ações da tabela '+catalogName,exact:true}).click();
        await page.getByRole('menuitem',{name:'Ver itens '+catalogName,exact:true}).click();
        await page.getByRole('heading',{name:'Itens: '+catalogName,exact:true}).waitFor();
        await audit(page,'journey-price-list-catalog-history');
    });
    await scenario('create-company-through-form',async()=>{
        check(page&&org,'DEPENDENCY');
        await go(page,'/customers');
        await page.getByRole('button',{name:'Novo Cadastro',exact:true}).click();
        const modal=page.getByRole('dialog').last();
        await modal.getByPlaceholder('Ex: Minha Empresa Ltda').fill(companyName);
        await modal.getByRole('button',{name:'Cadastrar Empresa'}).click();
        company=await persisted(()=>db.from('accounts').select('id,name').eq('organization_id',org).ilike('name',companyName),'COMPANY');
        await go(page,'/customers'); await page.getByText(company.name,{exact:true}).first().waitFor({state:'visible'});
        await capture(page,'journey-company');
    });
    await scenario('create-contact-linked-to-company',async()=>{
        check(company,'DEPENDENCY');
        await go(page,'/contacts');
        await page.getByRole('button',{name:'Novo Contato',exact:true}).click();
        const modal=page.getByRole('dialog').last();
        await modal.getByRole('combobox',{name:'Empresa'}).click();
        await page.getByRole('option',{name:company.name,exact:true}).click();
        await modal.getByRole('textbox',{name:/Nome Completo/}).fill(contactName);
        await modal.getByRole('textbox',{name:/Email/}).fill('journey-'+suffix+'@example.invalid');
        await modal.getByRole('button',{name:'Cadastrar Contato'}).click();
        contact=await persisted(()=>db.from('account_contacts').select('id,account_id,name').eq('organization_id',org).eq('email','journey-'+suffix+'@example.invalid'),'CONTACT');
        check(contact.account_id===company.id,'CONTACT_WRONG_COMPANY');
        await go(page,'/contacts'); await page.getByText(contact.name,{exact:true}).first().waitFor({state:'visible'});
        await capture(page,'journey-contact');
    });
    await scenario('reject-stale-company-edit-and-preserve-newer-save',async()=>{
        check(page&&company&&contact,'DEPENDENCY');
        const readAccount=()=>one(db.from('accounts').select('id,ie,aggregate_revision').eq('organization_id',org).eq('id',company.id),'ACCOUNT_REVISION');
        const openEditor=async(p)=>{
            await go(p,'/customers');
            await p.getByRole('button',{name:'Ações da empresa '+company.name,exact:true}).click();
            await p.getByRole('menuitem',{name:'Editar empresa '+company.name,exact:true}).click();
            const modal=p.getByRole('dialog',{name:'Editar Empresa'});
            await modal.waitFor(); return modal;
        };
        const original=await readAccount();
        check(typeof original.aggregate_revision==='string','ACCOUNT_INITIAL_REVISION');
        const stale=await openEditor(page);
        await stale.getByRole('textbox',{name:'Inscrição Estadual'}).fill('987654321');
        const newerPage=await newPage(); await login(newerPage,adminAccount);
        const newer=await openEditor(newerPage);
        await newer.getByRole('textbox',{name:'Inscrição Estadual'}).fill('123456789');
        await newer.getByRole('button',{name:'Salvar Alterações',exact:true}).click();
        await newer.waitFor({state:'hidden'});
        const saved=await readAccount();
        check(saved.ie==='123456789'&&saved.aggregate_revision!==original.aggregate_revision,'ACCOUNT_NEWER_SAVE');
        await stale.getByRole('button',{name:'Salvar Alterações',exact:true}).click();
        const alert=stale.getByRole('alert');
        await alert.waitFor();
        check((await alert.innerText()).includes('Empresa alterada por outra operação'),'ACCOUNT_CONFLICT_MESSAGE');
        check(await stale.getByRole('textbox',{name:'Inscrição Estadual'}).inputValue()==='987654321','ACCOUNT_STALE_DRAFT_PRESERVED');
        check((await readAccount()).aggregate_revision===saved.aggregate_revision&&(await readAccount()).ie===saved.ie,'ACCOUNT_NEWER_WRITE_PRESERVED');
        await capture(page,'journey-company-stale-conflict');
        await stale.getByRole('button',{name:'Cancelar',exact:true}).click();
        const reopened=await openEditor(page);
        check(await reopened.getByRole('textbox',{name:'Inscrição Estadual'}).inputValue()==='123456789','ACCOUNT_REOPEN_LATEST');
        await reopened.getByRole('button',{name:'Cancelar',exact:true}).click();
        await newerPage.context().close();
    });
    await scenario('create-lead-through-form',async()=>{
        check(page&&org,'DEPENDENCY');
        await go(page,'/leads');
        await page.getByRole('button',{name:'Novo Lead',exact:true}).click();
        const modal=page.getByRole('dialog').last();
        await modal.getByPlaceholder('Nome da empresa').fill(leadCompany);
        await modal.getByPlaceholder('Nome completo').fill('Pessoa Fictícia');
        await modal.getByPlaceholder('email@empresa.com').fill('lead-'+suffix+'@example.invalid');
        await modal.getByRole('button',{name:'Cadastrar Lead'}).click();
        const lead=await persisted(()=>db.from('leads').select('id,company,status').eq('organization_id',org).eq('email','lead-'+suffix+'@example.invalid'),'LEAD');
        check(lead.status==='Novo','LEAD_STATUS');
        await go(page,'/leads'); await page.getByText(lead.company,{exact:true}).filter({visible:true}).first().waitFor({state:'visible'});
        await capture(page,'journey-lead');
    });
    await scenario('create-opportunity-linked-to-company',async()=>{
        check(company,'DEPENDENCY');
        await go(page,'/pipeline');
        await page.getByRole('button',{name:'Nova Oportunidade',exact:true}).click();
        const modal=page.getByRole('dialog').last();
        await modal.getByPlaceholder('Ex: Renovação Datacenter').fill(dealName);
        await modal.getByRole('combobox').first().click();
        await page.getByRole('option',{name:company.name,exact:true}).click();
        const closeDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
        const expectedValue=await fillEstimatedDealValue(modal,1500000,'DEAL'); // R$ 15.000,00
        await modal.locator('#expected_close_date').fill(closeDate);
        check(await modal.locator('form').evaluate(form => form.checkValidity()),'DEAL_FORM_INVALID');
        await modal.getByRole('button',{name:'Criar Nova Oportunidade'}).click();
        createdDeal=await persisted(()=>db.from('deals').select('id,title,account_id,stage,value,expected_close_date').eq('organization_id',org).ilike('title',dealName),'DEAL');
        check(createdDeal.account_id===company.id,'DEAL_WRONG_COMPANY');
        check(Number(createdDeal.value)===expectedValue && String(createdDeal.expected_close_date).slice(0,10)===closeDate,'DEAL_FORM_VALUES');
        await go(page,'/pipeline'); await page.getByText(createdDeal.title,{exact:true}).first().waitFor({state:'visible'});
        await capture(page,'journey-opportunity');
    });
    await scenario('opportunity-explicit-currency-edit',async()=>{
        check(page&&org&&company,'DEPENDENCY');
        const actor=await one(db.from('profiles').select('id').eq('email',adminAccount.email),'CURRENCY_ACTOR');
        const name='Oportunidade Câmbio '+suffix, productName='Item Câmbio '+suffix;
        const fixture=read(await db.from('deals').insert({organization_id:org,owner_id:actor.id,account_id:company.id,title:name,company:company.name,stage:'qualification',value:500,expected_close_date:new Date(Date.now()+14*86400000).toISOString().slice(0,10)}).select('id').single(),'CURRENCY_DEAL');
        const item=read(await db.from('deal_products').insert({organization_id:org,deal_id:fixture.id,name:productName,sku:'QA-FX-'+suffix,unit_price:500,cost:400,margin:20,quantity:1,is_usd:false,usd_cost:0,exchange_rate:null,present_in_usd:false}).select('id').single(),'CURRENCY_ITEM');
        const readItem=()=>db.from('deal_products').select('cost,unit_price,margin,is_usd,usd_cost,exchange_rate,present_in_usd').eq('organization_id',org).eq('id',item.id);
        const step=async(code,fn)=>{
            try{
                const value=await fn();
                console.log('CRM_CURRENCY_QA_STEP='+code);
                return value;
            }catch(error){
                await capture(page,'journey-currency-failure-'+code.toLowerCase()).catch(()=>{});
                if(error?.name==='TimeoutError')throw Error('PRODUCT_QA_CURRENCY_'+code+'_TIMEOUT');
                throw error;
            }
        };
        const poll=async(predicate,code)=>{
            for(let i=0;i<40;i++){
                const p=await one(readItem(),code);
                if(predicate(p))return p;
                await page.waitForTimeout(300);
            }
            await capture(page,'journey-currency-failure-'+code.toLowerCase()).catch(()=>{});
            check(false,code+'_NOT_PERSISTED');
        };
        const open=async()=>{
            // Existing pipeline deep-link uses the same authorized deal projection
            // as card activation and avoids relying on an off-screen draggable card.
            await step('OPEN_ROUTE',()=>go(page,'/pipeline?dealId='+fixture.id));
            const modal=page.getByRole('dialog',{name:'Detalhes da oportunidade: '+name,exact:true});
            await step('OPEN_MODAL',()=>modal.waitFor({state:'visible'}));
            await step('PRODUCT_TAB',()=>modal.getByRole('tab',{name:'Produtos',exact:true}).click());
            const expand=modal.getByRole('button',{name:'Detalhes financeiros de '+productName,exact:true});
            await step('PRODUCT_LOADED',()=>expand.waitFor({state:'visible'}));
            return {modal,expand};
        };
        const stableBrl=p=>Number(p.cost)===400&&Number(p.unit_price)===500;
        const {modal,expand}=await open();
        await capture(page,'journey-currency-before-edit');
        await step('EDIT_DEAL',()=>modal.getByRole('button',{name:'Editar',exact:true}).click());
        await step('EXPAND_PRODUCT',()=>expand.click());
        check(await expand.getAttribute('aria-expanded')==='true','CURRENCY_EXPANDED');
        const mode=modal.getByRole('checkbox',{name:'Custo em Dólar (USD)'});
        await step('USD_MODE',()=>mode.check());
        await poll(p=>p.is_usd&&p.exchange_rate===null&&p.usd_cost===null&&stableBrl(p)&&!p.present_in_usd,'CURRENCY_ENABLE_NO_DEFAULT');
        const rate=modal.getByRole('spinbutton',{name:'PTAX',exact:true});
        const usd=modal.getByRole('spinbutton',{name:'Custo USD',exact:true});
        await step('ABSENT_INPUTS',async()=>{
            check(await rate.inputValue()===''&&await usd.inputValue()==='','CURRENCY_ABSENT_INPUTS');
            check(await modal.getByRole('checkbox',{name:'Apresentar em USD',exact:true}).isDisabled(),'CURRENCY_PRESENTATION_GUARD');
        });
        await capture(page,'journey-currency-no-default');
        await step('FILL_USD_COST',()=>usd.fill('100'));
        await poll(p=>Number(p.usd_cost)===100&&p.exchange_rate===null&&stableBrl(p),'CURRENCY_COST_NO_RATE');
        await step('FILL_RATE',()=>rate.fill('5.2'));
        await poll(p=>Number(p.exchange_rate)===5.2&&Number(p.cost)===520&&Number(p.unit_price)===650,'CURRENCY_EXPLICIT_CONVERSION');
        const present=modal.getByRole('checkbox',{name:'Apresentar em USD',exact:true});
        await step('PRESENT_USD',()=>present.check());
        await poll(p=>p.present_in_usd===true,'CURRENCY_VALID_PRESENTATION');
        await step('CLEAR_RATE',()=>rate.fill(''));
        await poll(p=>p.exchange_rate===null&&Number(p.cost)===520&&Number(p.unit_price)===650&&!p.present_in_usd,'CURRENCY_CLEAR_RATE');
        check(await present.isDisabled(),'CURRENCY_CLEAR_PRESENTATION_GUARD');
        await capture(page,'journey-currency-cleared-rate');
        const reopened=await open();
        await step('REOPEN_PRODUCT',()=>reopened.expand.click());
        await step('REOPEN_MODE',()=>reopened.modal.getByRole('checkbox',{name:'Custo em Dólar (USD)'}).waitFor({state:'visible'}));
        const final=await one(readItem(),'CURRENCY_REOPEN');
        check(final.exchange_rate===null&&Number(final.cost)===520&&Number(final.unit_price)===650&&!final.present_in_usd,'CURRENCY_REOPEN_SNAPSHOT');
        await capture(page,'journey-currency-reopened');
    });
    await scenario('opportunity-read-only-supplier-references',async()=>{
        check(page&&org&&createdDeal,'DEPENDENCY');
        const sku='QA-PL-'+suffix, catalogSku=sku+'-CAT';
        const itemBefore=read(await db.from('deal_products').select('id,cost,unit_price').eq('organization_id',org).eq('deal_id',createdDeal.id).order('id'),'SUPPLIER_DEAL_ITEMS_BEFORE');
        const dealBefore=await one(db.from('deals').select('value').eq('organization_id',org).eq('id',createdDeal.id),'SUPPLIER_DEAL_BEFORE');
        const catalogBefore=read(await db.from('products').select('id,cost,price').eq('organization_id',org).in('sku',[sku,catalogSku]).order('id'),'SUPPLIER_CATALOG_BEFORE');
        check(catalogBefore.length===2,'SUPPLIER_CATALOG_FIXTURES');
        const originalViewport=page.viewportSize();
        const originalTheme=await page.locator('html').evaluate(n=>n.classList.contains('dark'))?'dark':'light';
        let phase='INITIAL';
        const matrixFailures=[];
        const matrixPasses=[];
        const expectedStates=8;
        const step=async(code,fn)=>{
            try{
                const value=await fn();
                console.log('CRM_SUPPLIER_QA_STEP='+phase+'_'+code);
                return value;
            }catch(error){
                await capture(page,'journey-supplier-reference-failure-'+phase.toLowerCase()+'-'+code.toLowerCase()).catch(()=>{});
                if(error?.name==='TimeoutError')throw Error('PRODUCT_QA_SUPPLIER_'+phase+'_'+code+'_TIMEOUT');
                throw error;
            }
        };
        const shell=page.locator('[data-slot="crm-dashboard-shell"]');
        const setShellTheme=async(wanted)=>{
            // A controlled opportunity dialog deliberately makes the underlying
            // dashboard inert. Never click its theme control while it is open.
            await step('RETURN_TO_SHELL',()=>go(page,'/pipeline'));
            await step('SHELL_INTERACTIVE',async()=>{
                await shell.waitFor({state:'visible'});
                check(await shell.evaluate(node=>!node.inert),'SUPPLIER_SHELL_INERT');
            });
            await step('THEME',async()=>{
                const current=await page.locator('html').evaluate(n=>n.classList.contains('dark')?'dark':'light');
                await theme(page,wanted,true);
                if(current!==wanted){
                    await page.waitForFunction(()=>['saved','failed'].includes(document.documentElement.dataset.themeSaveState));
                    check(await page.locator('html').getAttribute('data-theme-save-state')==='saved','SUPPLIER_THEME_PERSISTED');
                }
            });
        };
        const openSelection=async(wanted)=>{
            await setShellTheme(wanted);
            await step('OPEN_ROUTE',()=>go(page,'/pipeline?dealId='+createdDeal.id));
            await step('THEME_AFTER_REOPEN',async()=>{
                check(await page.locator('html').evaluate(n=>n.classList.contains('dark'))===(wanted==='dark'),'SUPPLIER_THEME_AFTER_REOPEN');
            });
            const modal=page.getByRole('dialog',{name:'Detalhes da oportunidade: '+createdDeal.title,exact:true});
            await step('OPEN_DIALOG',()=>modal.waitFor({state:'visible'}));
            await step('PRODUCT_TAB',()=>modal.getByRole('tab',{name:'Produtos',exact:true}).click());
            await step('EDIT',()=>modal.getByRole('button',{name:'Editar',exact:true}).click());
            await step('ADD',()=>modal.getByRole('button',{name:'Adicionar Item',exact:true}).click());
            return modal;
        };
        const select=async(modal,value)=>{
            const search=modal.getByRole('textbox',{name:'Pesquisar catálogo'});
            await step('SEARCH',()=>search.fill(value));
            const match=modal.getByRole('button').filter({has:page.getByText(value,{exact:true})});
            await step('SELECT',()=>match.click());
            const panel=modal.getByRole('region',{name:'Referências de custo do fornecedor'});
            await step('QUERY',()=>panel.getByRole('button',{name:'Consultar referências',exact:true}).click());
            return panel;
        };
        const reachable=async(control,code)=>{
            await step(code,async()=>{
                // Playwright trial checks visibility, stability, event reception
                // and enabled state without activating an actual write action.
                await control.click({trial:true});
                check(await control.evaluate(node=>{
                    const r=node.getBoundingClientRect();
                    return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
                }),code+'_IN_VIEWPORT');
            });
        };
        const auditSelection=async(modal,panel,label,device,wanted)=>{
            await step('ACCESSIBLE_CONTROLS',async()=>{
                check(await modal.getByRole('combobox',{name:'Empresa vinculada',exact:true}).count()===1,'SUPPLIER_ACCOUNT_LABEL');
                check(await modal.getByRole('spinbutton',{name:'Quantidade',exact:true}).inputValue()==='1','SUPPLIER_QUANTITY_LABEL');
                const cancel=modal.getByRole('button',{name:'Cancelar',exact:true});
                check(await cancel.getAttribute('data-variant')==='outline','SUPPLIER_CANCEL_SECONDARY');
                check(await cancel.getAttribute('aria-expanded')==='true','SUPPLIER_CANCEL_EXPANDED');
                const itemRegion=modal.getByRole('region',{name:'Itens da oportunidade',exact:true});
                check(await itemRegion.getAttribute('tabindex')==='0','SUPPLIER_TABLE_FOCUSABLE');
                await itemRegion.focus();
                check(await itemRegion.evaluate(node=>document.activeElement===node),'SUPPLIER_TABLE_KEYBOARD_FOCUS');
            });
            const name=label+'-'+device.name+'-'+wanted;
            if(device.name==='desktop'){
                await step('DESKTOP_AUDIT',async()=>{
                    await panel.getByRole('button',{name:'Ocultar referências',exact:true}).scrollIntoViewIfNeeded();
                    await audit(page,name);
                });
            }else{
                await reachable(modal.getByRole('textbox',{name:'Pesquisar catálogo',exact:true}),'MOBILE_SEARCH');
                await reachable(modal.getByRole('button',{name:'Cancelar',exact:true}),'MOBILE_CANCEL');
                await reachable(modal.getByRole('spinbutton',{name:'Quantidade',exact:true}),'MOBILE_QUANTITY');
                await reachable(modal.getByRole('button',{name:'Incluir na Oportunidade',exact:true}),'MOBILE_INCLUDE');
                await reachable(panel.getByRole('button',{name:'Ocultar referências',exact:true}),'MOBILE_DISCLOSURE');
                await step('MOBILE_WIDTH_AND_CAPTURE',async()=>{
                    check(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'SUPPLIER_MOBILE_PANEL_WIDTH');
                    check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'SUPPLIER_MOBILE_DOCUMENT_WIDTH');
                    await capture(page,name);
                });
            }
        };
        const recordMatrixFailure=(error,state)=>{
            const code=error instanceof Error?error.message.match(/^PRODUCT_QA_[A-Z0-9_]+/)?.[0]:null;
            const failure={name:'supplier-selection-'+state.toLowerCase().replaceAll('_','-'),kind:'supplier-matrix',code:code||(error?.name==='TimeoutError'?'TIMEOUT':'ASSERTION_OR_RUNTIME')};
            matrixFailures.push(failure);
            result.failures.push(failure);
            console.error('CRM_SUPPLIER_QA_MATRIX_FAIL='+JSON.stringify(failure));
        };
        try{
            for(const device of [{name:'desktop',width:1440,height:960},{name:'mobile',width:390,height:844}]){
                for(const wanted of ['light','dark']){
                    for(const state of ['priced','catalog']){
                        phase=(device.name+'_'+wanted+'_'+state).toUpperCase();
                        // Each state is a fresh authorized route with its theme
                        // already persisted. A failing state cannot hide the
                        // other seven; every failure still fails the journey.
                        try{
                            await step('VIEWPORT',()=>page.setViewportSize({width:device.width,height:device.height}));
                            const modal=await openSelection(wanted);
                            const panel=await select(modal,state==='priced'?sku:catalogSku);
                            if(state==='priced'){
                                await step('PRICED_REFERENCE',async()=>{
                                    await panel.getByText('Tabela fornecedor '+suffix,{exact:true}).waitFor();
                                    check(await panel.getByText('Tabela mista '+suffix,{exact:true}).isVisible(),'SUPPLIER_MIXED_REFERENCE_PRESENT');
                                    check(await panel.getByText('Cadastro fornecedor '+suffix,{exact:true}).count()===0,'SUPPLIER_CATALOG_NULL_EXCLUDED');
                                    check(await panel.getByText(/^USD 12\.5/).isVisible()&&await panel.getByText(/^BRL 12\.5/).isVisible(),'SUPPLIER_ORIGINAL_CURRENCY');
                                });
                            }else{
                                await step('MISSING_REFERENCE',async()=>{
                                    await panel.getByText('Nenhuma referência de custo nas importações consultadas. O produto continua disponível no catálogo.',{exact:true}).waitFor();
                                    check(await modal.getByText('O catálogo não possui todos os valores financeiros. Defina o custo e o preço de venda na oportunidade antes de concluir a precificação.',{exact:true}).isVisible(),'SUPPLIER_UNPRICED_NOTICE');
                                });
                            }
                            await auditSelection(modal,panel,state==='priced'?'journey-supplier-reference-priced':'journey-supplier-reference-catalog-only',device,wanted);
                            await step('CANCEL_WITHOUT_WRITE',async()=>{
                                await modal.getByRole('button',{name:'Cancelar',exact:true}).click();
                                await modal.getByRole('textbox',{name:'Pesquisar catálogo'}).waitFor({state:'hidden'});
                                await panel.waitFor({state:'hidden'});
                                check(await modal.getByRole('button',{name:'Adicionar Item',exact:true}).getAttribute('aria-expanded')==='false','SUPPLIER_CANCEL_RESET');
                            });
                            matrixPasses.push(phase);
                            console.log('CRM_SUPPLIER_QA_MATRIX_PASS='+phase);
                        }catch(error){
                            recordMatrixFailure(error,phase);
                            await capture(page,'journey-supplier-reference-matrix-failure-'+phase.toLowerCase()).catch(()=>{});
                        }
                    }
                }
            }
        }finally{
            phase='RESTORE';
            try{
                if(originalViewport)await page.setViewportSize(originalViewport);
                await setShellTheme(originalTheme);
            }catch(error){recordMatrixFailure(error,phase);}
        }
        const itemAfter=read(await db.from('deal_products').select('id,cost,unit_price').eq('organization_id',org).eq('deal_id',createdDeal.id).order('id'),'SUPPLIER_DEAL_ITEMS_AFTER');
        const dealAfter=await one(db.from('deals').select('value').eq('organization_id',org).eq('id',createdDeal.id),'SUPPLIER_DEAL_AFTER');
        const catalogAfter=read(await db.from('products').select('id,cost,price').eq('organization_id',org).in('sku',[sku,catalogSku]).order('id'),'SUPPLIER_CATALOG_AFTER');
        check(JSON.stringify(itemBefore)===JSON.stringify(itemAfter)&&dealBefore.value===dealAfter.value,'SUPPLIER_DEAL_UNCHANGED');
        check(JSON.stringify(catalogBefore)===JSON.stringify(catalogAfter),'SUPPLIER_CATALOG_UNCHANGED');
        console.log('CRM_SUPPLIER_QA_MATRIX='+JSON.stringify({expected:expectedStates,passed:matrixPasses,failed:matrixFailures.map(f=>({name:f.name,code:f.code}))}));
        check(matrixFailures.length===0&&matrixPasses.length===expectedStates&&new Set(matrixPasses).size===expectedStates,'SUPPLIER_MATRIX_FAILED');
        return {supplierSelectionMatrix:{expected:expectedStates,passed:matrixPasses}};
    });
    await scenario('create-activity-linked-to-opportunity',async()=>{
        check(company&&createdDeal,'DEPENDENCY');
        await go(page,'/activities');
        await page.getByRole('button',{name:'Nova Atividade',exact:true}).click();
        await page.getByPlaceholder('Ex: Reunião de Alinhamento, Follow-up...').fill(activityName);
        const clientSelect=page.locator('select').filter({has:page.locator('option[value="'+company.id+'"]')});
        const dealSelect=page.locator('select').filter({has:page.locator('option[value="'+createdDeal.id+'"]')});
        await clientSelect.selectOption(company.id); await dealSelect.selectOption(createdDeal.id);
        await page.getByRole('button',{name:'Criar Atividade',exact:true}).click();
        activity=await persisted(()=>db.from('activities').select('id,title,account_id,deal_id').eq('organization_id',org).ilike('title',activityName),'ACTIVITY');
        check(activity.account_id===company.id&&activity.deal_id===createdDeal.id,'ACTIVITY_LINKS');
        await go(page,'/activities'); await page.getByText(activity.title,{exact:true}).first().waitFor({state:'visible'});
        await capture(page,'journey-activity');
    });
    await scenario('save-and-reopen-proposal-draft',async()=>{
        check(seedDeal,'DEPENDENCY');
        const url='/pipeline/proposals/editor/'+seedDeal.id;
        await go(page,url);
        await page.locator('[data-slot="proposal-editor"]').waitFor({state:'visible'});
        const title=page.getByRole('textbox',{name:'Título da proposta',exact:true});
        await title.fill(draftTitle);
        const response=page.waitForResponse(res=>new URL(res.url()).pathname==='/api/proposals/save-draft'&&res.request().method()==='POST');
        await page.getByRole('button',{name:'Salvar',exact:true}).click();
        check((await response).ok(),'DRAFT_SAVE_HTTP');
        draft=await persisted(()=>db.from('proposals').select('id,deal_id,status,total,version,content_json,number').eq('organization_id',org).eq('title',draftTitle),'DRAFT');
        check(draft.deal_id===seedDeal.id&&draft.status==='draft'&&Number(draft.total)===15000&&draft.number&&draft.content_json?.editableTexts?.proposalTitle===draftTitle,'DRAFT_PERSISTED_VALUES');
        await go(page,url+'?sourceProposalId='+draft.id);
        await title.waitFor({state:'visible'});
        check(await title.inputValue()===draftTitle,'DRAFT_REOPEN_CONTENT');
        await capture(page,'journey-draft-reopened');
    });
    await scenario('real-orders-list-and-status-write',async()=>{
        check(order&&seedDeal,'DEPENDENCY');
        await go(page,'/sales-orders');
        const row=page.getByRole('row').filter({hasText:seedDeal.title}).first();
        await row.waitFor({state:'visible'});
        await row.getByRole('button',{name:'Mudar para Entregue'}).click();
        const changed=await persisted(()=>db.from('sales_orders').select('id,status,total_value').eq('organization_id',org).eq('id',order.id).eq('status','entregue'),'ORDER_STATUS');
        check(Number(changed.total_value)===Number(order.total_value),'ORDER_AMOUNT_CHANGED');
        await go(page,'/sales-orders'); await page.getByRole('row').filter({hasText:seedDeal.title}).first().getByText('Entregue',{exact:true}).waitFor({state:'visible'});
        await capture(page,'journey-order-reopened');
    });
    await scenario('sales-owner-read-scope-and-debug-retirement',async()=>{
        check(page&&org&&seedDeal&&order,'DEPENDENCY');
        const sellerAccount=findAccount('qa-sales@example.invalid');
        check(sellerAccount,'SALES_SCOPE_SELLER');
        const sellerProfile=await one(db.from('profiles').select('id').eq('email',sellerAccount.email).eq('organization_id',org),'SALES_SCOPE_ACTOR');
        const ownTitle='Venda própria QA '+suffix;
        const ownDeal=read(await db.from('deals').insert({organization_id:org,owner_id:sellerProfile.id,
            account_id:seedDeal.account_id,title:ownTitle,company:'Empresa sintética',stage:'qualification',value:2500})
            .select('id').single(),'SALES_SCOPE_OWN_DEAL');
        const ownOrder=read(await db.from('sales_orders').insert({organization_id:org,deal_id:ownDeal.id,
            created_by:sellerProfile.id,status:'pedido_gerado',billing_entity:'infodive',total_value:2500,
            created_at:'2026-01-01T12:00:00Z',updated_at:'2026-01-01T12:00:00Z'}).select('id').single(),'SALES_SCOPE_OWN_ORDER');
        // Give both owners a real overdue installment so absence of the
        // other owner's alert is a meaningful negative assertion.
        read(await db.from('sales_order_installments').insert([
            {organization_id:org,sales_order_id:ownOrder.id,amount:10,due_date:'2026-01-01',status:'pending'},
            {organization_id:org,sales_order_id:order.id,amount:10,due_date:'2026-01-01',status:'pending'}
        ]),'SALES_SCOPE_OVERDUE_FIXTURES');
        const adminAlerts=await page.request.get(base+'/api/sales/alerts');
        check(adminAlerts.ok(),'SALES_SCOPE_ADMIN_ALERTS_HTTP');
        const adminPayload=await adminAlerts.json();
        check(adminPayload.success===true&&Array.isArray(adminPayload.alerts)&&
            adminPayload.alerts.some(a=>a.orderId===ownOrder.id&&a.type==='pagamento_atrasado')&&
            adminPayload.alerts.some(a=>a.orderId===order.id&&a.type==='pagamento_atrasado'),'SALES_SCOPE_ADMIN_BOTH_ALERTS');
        await go(page,'/sales-orders');
        await page.getByRole('row').filter({hasText:ownTitle}).first().waitFor({state:'visible'});
        await page.getByRole('row').filter({hasText:seedDeal.title}).first().waitFor({state:'visible'});
        const seller=await newPage(); await login(seller,sellerAccount);
        await go(seller,'/sales-orders');
        await seller.getByRole('row').filter({hasText:ownTitle}).first().waitFor({state:'visible'});
        check(await seller.getByRole('row').filter({hasText:seedDeal.title}).count()===0,'SALES_SCOPE_FOREIGN_OWNER');
        const alerts=await seller.request.get(base+'/api/sales/alerts');
        check(alerts.ok(),'SALES_SCOPE_ALERTS_HTTP');
        const payload=await alerts.json();
        check(payload.success===true&&Array.isArray(payload.alerts)&&payload.alerts.some(a=>a.orderId===ownOrder.id&&a.type==='pagamento_atrasado')&&
            !payload.alerts.some(a=>a.orderId===order.id),'SALES_SCOPE_ALERTS_OWNERSHIP');
        const debug=await seller.request.get(base+'/debug');
        check(debug.status()===403&&(await debug.json()).error==='Acesso negado.','DEBUG_ROLE_DENIED');
        const adminDebug=await page.request.get(base+'/debug');
        check(adminDebug.status()===200&&Object.keys(await adminDebug.json()).sort().join(',')==='checks,status','DEBUG_NO_RECORDS');
        await capture(seller,'journey-sales-owner-scope');
    });
    await scenario('independent-tenant-and-api-boundary',async()=>{
        check(seedDeal&&foreignDeal&&org&&otherOrg,'DEPENDENCY');
        other=await newPage(); await login(other,isolatedAccount);
        await go(other,'/pipeline');
        await other.getByText(foreignDeal.title,{exact:true}).first().waitFor({state:'visible'});
        check(await other.getByText(seedDeal.title,{exact:true}).count()===0,'CROSS_TENANT_LIST');
        const attempt=await other.request.post(base+'/api/proposals/save-draft',{data:{
            dealId:seedDeal.id,activeSections:['cover'],editableTexts:{proposalTitle:'Forbidden '+suffix},config:{template:'executivo'}
        }});
        check(attempt.status()===404,'CROSS_TENANT_SAVE_DENIED');
        const rows=read(await db.from('proposals').select('id').eq('title','Forbidden '+suffix),'CROSS_TENANT_READBACK');
        check(rows.length===0,'CROSS_TENANT_UNEXPECTED_WRITE');
        await go(other,'/customers');
        if(company) check(await other.getByText(company.name,{exact:true}).count()===0,'CROSS_TENANT_COMPANY');
        await capture(other,'journey-tenant-boundary');
    });
    await scenario('foreign-editor-denied', async()=>{
        check(other&&seedDeal,'DEPENDENCY');
        await other.goto(base+'/pipeline/proposals/editor/'+seedDeal.id,{waitUntil:'networkidle'});
        await other.getByText('Algo deu errado no sistema',{exact:true}).waitFor({state:'visible'});
        check(await other.locator('[data-slot="proposal-editor"]').count()===0,'FOREIGN_EDITOR_VISIBLE');
        await capture(other,'editor-access-denied');
    });
    await scenario('anonymous-root-protection',async()=>{
        external=await newPage();
        await external.goto(base+'/',{waitUntil:'networkidle'});
        await external.waitForURL(url=>url.pathname==='/login');
    });
    await scenario('anonymous-token-denial-and-view-receipt',async()=>{
        check(room&&inactiveRoom&&sentProposal&&originalDraft,'DEPENDENCY');
        check(external,'DEPENDENCY');
        const bad=await external.request.get(base+'/api/proposals/public/'+token());
        const unpublished=await external.request.get(base+'/api/proposals/public/'+originalDraft.public_token);
        check(bad.status()===404&&unpublished.status()===404,'PUBLIC_INVALID_OR_DRAFT');
        const before=await one(db.from('proposals').select('status,viewed_at').eq('id',sentProposal.id),'VIEW_BEFORE');
        check(before.status==='sent'&&!before.viewed_at,'VIEW_FIXTURE');
        await go(external,'/proposals/public/'+sentProposal.public_token);
        await external.getByRole('heading',{name:publicTitle,exact:true}).first().waitFor({state:'visible'});
        await external.locator('#proposal-cover-page').waitFor({state:'visible'});
        await external.getByText('Conteúdo público fictício',{exact:true}).waitFor({state:'visible'});
        const viewed=await persisted(()=>db.from('proposals').select('viewed_at,status').eq('id',sentProposal.id).eq('status','viewed'),'VIEW_RECEIPT');
        check(viewed.viewed_at,'VIEW_TIMESTAMP');
        await go(external,'/portal/'+inactiveRoom.access_token);
        await external.getByRole('heading',{name:/Acesso Restrito/}).waitFor({state:'visible'});
        await capture(external,'portal-inactive');
        await go(external,'/portal/'+room.access_token);
        await external.getByText(seedDeal.title,{exact:true}).first().waitFor({state:'visible'});
        const accessed=await one(db.from('deal_rooms').select('last_accessed_at').eq('id',room.id),'ROOM_RECEIPT');
        check(accessed.last_accessed_at,'ROOM_ACCESS_TIMESTAMP');
    });
    await scenario('public-signature-concurrency-and-projection',async()=>{
        check(external&&seedDeal&&org,'DEPENDENCY');
        const price=199;
        const proposal=read(await db.from('proposals').insert({
            organization_id:org,deal_id:seedDeal.id,title:'QA assinatura sintética',number:'QA-SIGN-'+suffix,
            status:'sent',public_token:token(),allow_signature:true,version:1,total:price,subtotal:price,
            company_name:seedDeal.company,products_json:[{id:'synthetic-product',name:'QA produto',quantity:1,unit_price:price,cost:111,margin:44}],
            content_json:{activeSections:['cover'],config:{template:'executivo'},products:[{cost:111}]}
        }).select('id,public_token').single(),'SIGNATURE_FIXTURE');
        const view=await external.request.get(base+'/api/proposals/public/'+proposal.public_token);
        check(view.ok(),'PUBLIC_SIGNATURE_VIEW');
        const visible=await view.json();
        check(visible.status==='viewed' && visible.products[0].unit_price===price && !('cost' in visible.products[0])
            && !('margin' in visible.products[0]) && !('organization_id' in visible) && !('products' in visible.content),
            'PUBLIC_PROJECTION');
        const payload={token:proposal.public_token,signatureData:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP5sAAAAASUVORK5CYII=',
            signatureType:'draw',signerName:'Synthetic QA',signerEmail:'signature@example.invalid',agreedToTerms:true};
        const noConsent=await external.request.post(base+'/api/proposals/sign',{data:{...payload,agreedToTerms:false}});
        check(noConsent.status()===400,'SIGN_CONSENT_REQUIRED');
        const concurrent=await Promise.all([1,2].map(()=>external.request.post(base+'/api/proposals/sign',{data:payload})));
        check(concurrent.every(r=>r.ok()),'SIGN_CONCURRENT_HTTP');
        const receipts=await Promise.all(concurrent.map(r=>r.json()));
        check(receipts.every(r=>r.success===true)&&receipts[0].signatureId===receipts[1].signatureId
            && receipts.filter(r=>!r.replayed).length===1,'SIGN_SINGLE_RECEIPT');
        const stored=read(await db.from('proposal_signatures').select('id,certificate_hash').eq('proposal_id',proposal.id),'SIGNATURE_ROWS');
        check(stored.length===1 && stored[0].id===receipts[0].signatureId && stored[0].certificate_hash===receipts[0].certificateHash,'SIGNATURE_PERSISTED');
        const final=await one(db.from('proposals').select('status,signed_at').eq('id',proposal.id),'SIGNED_STATUS');
        check(final.status==='signed'&&final.signed_at,'SIGNATURE_STATUS_COMMITTED');
        const second=await external.request.post(base+'/api/proposals/sign',{data:{...payload,signerEmail:'different@example.invalid'}});
        check(second.status()===400,'DIFFERENT_SECOND_SIGNATURE_DENIED');
    });
    await scenario('contract-draft-document-pdf-and-internal-acceptance',async()=>{
        check(page&&org&&other,'DEPENDENCY');
        const title='Contrato Jornada '+suffix;
        await go(page,'/contracts');
        await page.getByRole('button',{name:'Novo Contrato',exact:true}).first().click();
        await page.getByLabel('Título do contrato').fill(title);
        await page.getByLabel('Empresa',{exact:true}).fill('Empresa QA Contrato');
        await page.getByLabel('Valor (R$)',{exact:true}).fill('123.45');
        await page.getByLabel('Texto do contrato').fill('Documento sintético inicial.');
        await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click();
        await page.getByRole('article',{name:'Texto salvo do contrato'}).waitFor({state:'visible'});
        const contract=await persisted(()=>db.from('contracts').select('id,status,value,content_json').eq('organization_id',org).eq('title',title),'CONTRACT');
        check(contract.status==='draft'&&Number(contract.value)===123.45&&contract.content_json.text==='Documento sintético inicial.','CONTRACT_PERSISTED');
        await page.getByRole('button',{name:'Editar rascunho'}).click();
        await page.getByLabel('Texto do contrato').fill('Documento sintético revisado.');
        await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click();
        // A controlled textarea may expose its new text before the save completes.
        // Require the editor to close and the saved-document article to render.
        await page.getByRole('dialog',{name:'Editar rascunho'}).waitFor({state:'hidden'});
        await page.getByRole('article',{name:'Texto salvo do contrato'}).filter({hasText:'Documento sintético revisado.'}).waitFor({state:'visible'});
        const updated=await one(db.from('contracts').select('content_json').eq('id',contract.id),'CONTRACT_EDIT');
        check(updated.content_json.text==='Documento sintético revisado.','CONTRACT_EDIT_PERSISTED');
        const pdf=await page.request.get(base+'/api/contracts/'+contract.id+'/pdf');
        check(pdf.ok()&&pdf.headers()['content-type']?.includes('application/pdf')&&(await pdf.body()).subarray(0,5).toString()==='%PDF-','CONTRACT_REAL_PDF');
        const foreignPdf=await other.request.get(base+'/api/contracts/'+contract.id+'/pdf');
        check(foreignPdf.status()===404,'CONTRACT_FOREIGN_PDF');
        await capture(page,'contract-document-persisted');
        await page.getByRole('button',{name:'Registrar aceite interno',exact:true}).click();
        await page.getByRole('checkbox',{name:/Confirmo, em meu próprio nome/}).check();
        await page.getByRole('button',{name:'Confirmar aceite interno'}).click();
        await page.getByRole('region',{name:'Comprovante de aceite interno'}).waitFor({state:'visible'});
        const accepted=await one(db.from('contracts').select('status,signer_name,signature_image,content_json').eq('id',contract.id),'CONTRACT_ACCEPT');
        check(accepted.status==='signed'&&accepted.signer_name&&!accepted.signature_image&&accepted.content_json.text==='Documento sintético revisado.','CONTRACT_ACCEPT_PERSISTED');
        check(await page.getByRole('button',{name:'Editar rascunho'}).count()===0,'CONTRACT_ACCEPT_IMMUTABLE_UI');
        await capture(page,'contract-acceptance');
        await page.getByRole('button',{name:'Fechar',exact:true}).click();
    });
    await scenario('automation-configure-activate-real-event-task-history',async()=>{
        check(page&&org&&company,'DEPENDENCY');
        const flowName='Fluxo Jornada '+suffix, taskName='Tarefa Fluxo '+suffix, opportunityName='Oportunidade Fluxo '+suffix;
        let phase='open_workspace';
        try {
        await go(page,'/automations');
        phase='open_editor';
        await page.getByRole('button',{name:'Criar Fluxo',exact:true}).click();
        const wizard=page.getByRole('dialog',{name:'Novo Fluxo de Trabalho'});
        phase='name';
        await wizard.getByRole('textbox',{name:'Nome da automação'}).fill(flowName);
        await wizard.getByRole('button',{name:'Próximo',exact:true}).click();
        phase='trigger';
        await wizard.getByRole('button',{name:/Oportunidade Criada/}).click();
        await wizard.getByRole('button',{name:'Adicionar condição',exact:true}).click();
        await wizard.getByLabel('Campo da condição 1').selectOption('value');
        await wizard.getByLabel('Comparação 1').selectOption('greater_than');
        await wizard.getByLabel('Valor da condição 1').fill('1000000');
        await wizard.getByRole('button',{name:'Próximo',exact:true}).click();
        phase='action';
        await wizard.getByLabel('Assunto ou título da ação 1').fill(taskName);
        await wizard.getByLabel('Prioridade da tarefa 1').selectOption('high');
        await wizard.getByLabel('Vencimento da tarefa 1 (dias corridos após o evento)').fill('3');
        phase='save';
        await wizard.getByRole('button',{name:'Salvar fluxo',exact:true}).click();
        await wizard.waitFor({state:'hidden'});
        phase='draft_receipt';
        const flow=await persisted(()=>db.from('automations').select('id,is_active,runtime_version,trigger_type,conditions,actions').eq('organization_id',org).eq('name',flowName),'AUTOMATION_DRAFT');
        check(flow.runtime_version===1&&flow.is_active===false&&flow.trigger_type==='deal_created'&&flow.actions?.[0]?.config?.title===taskName&&flow.actions[0].config.priority==='high'&&flow.actions[0].config.dueDays===3&&flow.conditions[0]?.value===1000000,'AUTOMATION_DRAFT_VALUES');
        phase='locate_rule';
        const card=page.locator('[data-slot="automation-card"]').filter({has:page.getByRole('heading',{name:flowName,exact:true})});
        phase='activation';
        const toggle=card.getByRole('checkbox',{name:'Habilitar automação'});
        await toggle.click();
        await persisted(()=>db.from('automations').select('id').eq('id',flow.id).eq('is_active',true),'AUTOMATION_ACTIVATION');
        phase='open_pipeline';
        await page.waitForFunction(name=>[...document.querySelectorAll('[data-slot="automation-card"]')].some(card=>card.querySelector('h3')?.textContent===name&&card.querySelector('input[type="checkbox"]')?.checked),flowName);
        await go(page,'/pipeline');
        await page.getByRole('button',{name:'Nova Oportunidade',exact:true}).click();
        const modal=page.getByRole('dialog').last();
        phase='fill_opportunity';
        await modal.getByPlaceholder('Ex: Renovação Datacenter').fill(opportunityName);
        await modal.getByRole('combobox').first().click();
        await page.getByRole('option',{name:company.name,exact:true}).click();
        const expectedValue=await fillEstimatedDealValue(modal,150000000,'AUTOMATION'); // R$ 1.500.000,00
        check(expectedValue>1000000,'AUTOMATION_FIXTURE_THRESHOLD');
        await modal.locator('#expected_close_date').fill(new Date(Date.now()+14*86400000).toISOString().slice(0,10));
        await modal.getByRole('button',{name:'Criar Nova Oportunidade'}).click();
        phase='event_receipt';
        const eventDeal=await persisted(()=>db.from('deals').select('id,owner_id,account_id,value').eq('organization_id',org).ilike('title',opportunityName),'AUTOMATION_EVENT');
        check(Number(eventDeal.value)===expectedValue,'AUTOMATION_EVENT_AMOUNT_PERSISTED');
        phase='task_receipt';
        const tasks=read(await db.from('activities').select('id,deal_id,account_id,assignedTo,type,status,source,priority,dueDate').eq('organization_id',org).eq('deal_id',eventDeal.id).eq('source','automation').eq('title',taskName),'AUTOMATION_TASK_QUERY');
        if(!(tasks.length===1&&tasks[0].type==='task'&&tasks[0].status==='pending'&&tasks[0].assignedTo===eventDeal.owner_id&&tasks[0].account_id===eventDeal.account_id&&tasks[0].priority==='high'&&!!tasks[0].dueDate)){
            const actor=await one(db.from('profiles').select('id').eq('organization_id',org).eq('email',adminAccount.email),'AUTOMATION_ACTOR');
            const receipt=read(await db.rpc('crm_read_automations',{p_org:org,p_actor:actor.id,p_id:flow.id}),'AUTOMATION_DIAGNOSTIC_HISTORY');
            const statuses=['success','skipped','failed'],reasons=['condition_not_met','owner_unavailable','activation_actor_inactive','invalid_account','task_write_failed','invalid_definition'];
            console.error('CRM_AUTOMATION_DIAGNOSTIC='+JSON.stringify({tasks:tasks.length,history:(receipt.history||[]).slice(0,5).map(r=>({status:statuses.includes(r.status)?r.status:'unknown',reason:reasons.includes(r.reason)?r.reason:null,actionCount:Number.isInteger(r.action_count)?r.action_count:null}))}));
            throw Error('PRODUCT_QA_AUTOMATION_TASK_PERSISTED');
        }
        const persistedFlow=await one(db.from('automations').select('execution_count,success_count,failure_count,last_run_at').eq('id',flow.id),'AUTOMATION_COUNTERS');
        check(persistedFlow.execution_count===1&&persistedFlow.success_count===1&&persistedFlow.failure_count===0&&persistedFlow.last_run_at,'AUTOMATION_COUNTERS_PERSISTED');
        const below=read(await db.from('deals').insert({organization_id:org,owner_id:eventDeal.owner_id,account_id:eventDeal.account_id,title:'Fora da condição '+suffix,company:'QA',stage:'qualification',value:1000}).select('id').single(),'AUTOMATION_BELOW_THRESHOLD');
        const belowTasks=read(await db.from('activities').select('id').eq('organization_id',org).eq('deal_id',below.id).eq('title',taskName),'AUTOMATION_FILTERED_TASKS');
        check(belowTasks.length===0,'AUTOMATION_NONMATCHING_SKIPPED');
        await go(page,'/automations');
        phase='history';
        await card.getByRole('button',{name:'Ver execuções'}).click();
        const history=page.getByRole('dialog',{name:'Execuções de automação'});
        await history.getByText('Concluída',{exact:true}).waitFor({state:'visible'});
        await history.getByText('Condições do fluxo não atendidas pelo evento.',{exact:true}).waitFor({state:'visible'});
        check(await history.getByText('1 tarefa(s) criada(s)',{exact:true}).count()===1,'AUTOMATION_HISTORY_REAL');
        await capture(page,'automation-execution-persisted');
        phase='close_history';
        await history.getByRole('button',{name:'Fechar',exact:true}).click();
        phase='pause';
        await card.getByRole('checkbox',{name:'Habilitar automação'}).click();
        await persisted(()=>db.from('automations').select('id').eq('id',flow.id).eq('is_active',false),'AUTOMATION_PAUSED');
        } catch(error) {
            console.error('CRM_AUTOMATION_PHASE='+phase);
            if(error?.name==='TimeoutError')throw Error('PRODUCT_QA_AUTOMATION_TIMEOUT_'+phase.toUpperCase());
            throw error;
        }
    });
    await scenario('automation-daily-schedule-real-task-and-receipt',async()=>{
        check(page&&org&&company,'DEPENDENCY');
        const actor=await one(db.from('profiles').select('id').eq('organization_id',org).eq('email',adminAccount.email),'DAILY_ACTOR');
        const name='Revisão diária '+suffix,taskName='Tarefa diária '+suffix;
        const deal=read(await db.from('deals').insert({organization_id:org,owner_id:actor.id,account_id:company.id,title:'QA daily '+suffix,company:company.name,stage:'qualification',value:987654321}).select('id').single(),'DAILY_DEAL');
        await go(page,'/automations');
        await page.getByRole('button',{name:'Criar Fluxo',exact:true}).click();
        const wizard=page.getByRole('dialog',{name:'Novo Fluxo de Trabalho'});
        await wizard.getByRole('textbox',{name:'Nome da automação'}).fill(name);
        await wizard.getByRole('button',{name:'Próximo',exact:true}).click();
        await wizard.getByRole('button',{name:/Revisão diária/}).click();
        await wizard.getByLabel('Horário diário (Brasília)').fill('00:00');
        await wizard.getByRole('button',{name:'Adicionar condição',exact:true}).click();
        await wizard.getByLabel('Campo da condição 1').selectOption('value');
        await wizard.getByLabel('Valor da condição 1').fill('987654321');
        await wizard.getByRole('button',{name:'Próximo',exact:true}).click();
        await wizard.getByLabel('Assunto ou título da ação 1').fill(taskName);
        await wizard.getByRole('button',{name:'Salvar fluxo',exact:true}).click();
        await wizard.waitFor({state:'hidden'});
        const flow=await persisted(()=>db.from('automations').select('id,is_active,trigger_type,trigger_config').eq('organization_id',org).eq('name',name),'DAILY_FLOW');
        check(flow.is_active===false&&flow.trigger_type==='time_based'&&flow.trigger_config.dailyAt==='00:00','DAILY_CONFIG_PERSISTED');
        const card=page.locator('[data-slot="automation-card"]').filter({has:page.getByRole('heading',{name,exact:true})});
        await card.getByRole('checkbox',{name:'Habilitar automação'}).click();
        await persisted(()=>db.from('automations').select('id').eq('id',flow.id).eq('is_active',true),'DAILY_ACTIVATION');
        const plan=read(await db.rpc('crm_plan_scheduled_automations',{p_org:org,p_actor:actor.id,p_limit:100}),'DAILY_PLAN');
        const candidate=plan.items.find(x=>x.automation_id===flow.id&&x.deal_id===deal.id);
        check(candidate,'DAILY_MATCHING_CANDIDATE');
        const args={p_org:org,p_actor:actor.id,p_id:flow.id,p_deal:deal.id,p_day:plan.day,p_revision:candidate.revision};
        const receipt=read(await db.rpc('crm_execute_scheduled_automation',args),'DAILY_EXECUTION');
        const retry=read(await db.rpc('crm_execute_scheduled_automation',args),'DAILY_REPLAY');
        check(receipt.status==='success'&&receipt.action_count===1&&retry.replayed===true&&retry.receipt_id===receipt.receipt_id,'DAILY_IDEMPOTENCE');
        const tasks=read(await db.from('activities').select('id,assignedTo,source').eq('organization_id',org).eq('deal_id',deal.id).eq('title',taskName),'DAILY_TASK');
        check(tasks.length===1&&tasks[0].assignedTo===actor.id&&tasks[0].source==='automation','DAILY_TASK_PERSISTED');
        await go(page,'/automations');
        await card.getByRole('button',{name:'Ver execuções'}).click();
        const history=page.getByRole('dialog',{name:'Execuções de automação'});
        await history.getByText('Concluída',{exact:true}).waitFor({state:'visible'});
        await history.getByText(/Dia programado:/).waitFor({state:'visible'});
        await history.getByRole('button',{name:'Fechar',exact:true}).click();
        await card.getByRole('checkbox',{name:'Habilitar automação'}).click();
        await persisted(()=>db.from('automations').select('id').eq('id',flow.id).eq('is_active',false),'DAILY_PAUSED');
        await capture(page,'automation-daily-receipt');
    });
    await scenario('service-desk-actual-ticket-context-and-history',async()=>{
        check(page&&org&&company&&other,'DEPENDENCY');
        const actor=await one(db.from('profiles').select('id,full_name').eq('organization_id',org).eq('email',adminAccount.email),'SD_ACTOR');
        const foreign=await one(db.from('profiles').select('id').eq('organization_id',otherOrg).eq('email',isolatedAccount.email),'SD_FOREIGN');
        const title='Chamado Jornada '+suffix, contractTitle='Contrato Suporte Jornada '+suffix, assetName='Ativo Jornada '+suffix;
        const contract=read(await db.from('service_contracts').insert({organization_id:org,account_id:company.id,title:contractTitle,type:'support',status:'active'}).select('id').single(),'SD_CONTRACT');
        read(await db.from('customer_assets').insert({organization_id:org,account_id:company.id,service_contract_id:contract.id,type:'hardware',manufacturer:'QA',name_model:assetName,status:'active'}).select('id').single(),'SD_ASSET');
        const slaCalendar=read(await db.rpc('crm_sd_create_sla_calendar_v1',{p_actor:actor.id,p_organization:org,p_name:'Calendário QA '+suffix,p_timezone:'UTC',p_kind:'24x7',p_weekdays:[1,2,3,4,5,6,7],p_start_minute:0,p_end_minute:1440,p_holidays:[]}),'SD_CALENDAR');
        read(await db.rpc('crm_sd_create_sla_rule_v1',{p_actor:actor.id,p_organization:org,p_contract:contract.id,p_calendar:slaCalendar,p_priority:'normal',p_first:0,p_update:0,p_resolution:0}),'SD_RULE');
        await go(page,'/service-desk');
        const createTrigger=page.getByRole('button',{name:'Novo chamado',exact:true});
        const queue=page.getByRole('region',{name:'Lista de chamados'});
        await queue.waitFor({state:'visible'});
        const form=page.getByRole('form',{name:'Novo chamado'});
        check(await form.count()===0,'SD_FORM_NOT_COLLAPSED');
        await createTrigger.click();
        const createDialog=page.getByRole('dialog',{name:'Novo chamado',exact:true});
        await createDialog.waitFor({state:'visible'});
        await form.getByLabel('Assunto').fill(title);
        await page.keyboard.press('Escape');
        await createDialog.waitFor({state:'hidden'});
        await page.waitForFunction(()=>document.activeElement?.textContent?.includes('Novo chamado'));
        await createTrigger.click();
        await createDialog.waitFor({state:'visible'});
        check(await form.getByLabel('Assunto').inputValue()===title,'SD_DRAFT_PRESERVED');
        await form.getByLabel('Cliente do CRM').selectOption(company.id);
        await form.getByLabel('Contrato de serviço').selectOption(contract.id);
        await form.getByText(/Contratos e ativos do cliente/).click();
        await form.getByText('QA '+assetName,{exact:true}).waitFor({state:'visible'});
        await form.getByLabel('Assunto').fill(title);
        await form.getByLabel('Descrição').fill('Descrição sintética de atendimento.');
        await capture(page,'service-desk-create-dialog');
        await form.getByRole('button',{name:'Criar chamado',exact:true}).click();
        await createDialog.waitFor({state:'hidden'});
        const detail=page.getByRole('region',{name:'Detalhes do chamado'});
        await detail.getByRole('heading',{name:new RegExp(title)}).waitFor({state:'visible'});
        const panes=await page.locator('.ds-ticket-workspace').evaluate(node=>{
            const queue=node.querySelector('[aria-label="Lista de chamados"]')?.getBoundingClientRect();
            const detail=node.querySelector('[aria-label="Detalhes do chamado"]')?.getBoundingClientRect();
            return Boolean(queue&&detail&&queue.right<=detail.left+1&&Math.abs(queue.top-detail.top)<=2&&document.documentElement.scrollWidth<=innerWidth+1);
        });
        check(panes,'SD_DESKTOP_PANES');
        const detailSections=await detail.locator('[data-slot="workspace-detail-section"]').evaluateAll(nodes=>nodes.map(node=>({
            name:node.getAttribute('aria-label'),
            heading:node.querySelector('h3')?.textContent,
            fits:node.scrollWidth<=node.clientWidth+1
        })));
        check(detailSections.length===8&&detailSections.every(x=>x.name&&x.heading&&x.fits),'SD_SHARED_DETAIL_SECTIONS');
        const selectedRow=queue.locator('.ds-ticket-row[data-selected="true"]');
        await selectedRow.waitFor({state:'visible'});
        check(await selectedRow.evaluate(node=>{
            const css=getComputedStyle(node);
            const button=node.querySelector('button[aria-pressed="true"]');
            return !!button&&parseFloat(css.borderInlineStartWidth)>0&&css.borderInlineStartColor!=='rgba(0, 0, 0, 0)'&&node.scrollWidth<=node.clientWidth+1;
        }),'SD_SELECTED_ROW_STATE');
        await capture(page,'service-desk-selected-workspace');
        const workspace=read(await db.rpc('crm_sd_workspace_v2',{p_actor:actor.id,p_organization:org}),'SD_WORKSPACE');
        const ticket=workspace.tickets.find(t=>t.subject===title);
        check(ticket&&ticket.contract_title===contractTitle&&ticket.status==='new','SD_TICKET_PERSISTED');
        await detail.getByText('Prazo vencido sem registro',{exact:true}).first().waitFor({state:'visible'});
        check(ticket.sla_review?.needs_attention===true,'SD_SLA_REVIEW_PERSISTED_DEADLINE');
        const plan=read(await db.rpc('crm_sd_plan_escalations',{p_organization:org,p_actor:actor.id,p_recipient:actor.id,p_limit:100}),'SD_ESCALATION_PLAN');
        const candidate=plan.items.find(i=>i.ticket_id===ticket.id&&i.milestone==='first_response');
        check(candidate,'SD_ESCALATION_ELIGIBLE');
        const params={p_organization:org,p_actor:actor.id,p_recipient:actor.id,p_ticket:ticket.id,p_milestone:candidate.milestone,p_due_at:candidate.due_at};
        const escalation=read(await db.rpc('crm_sd_execute_escalation',params),'SD_ESCALATION_EXECUTION');
        const replay=read(await db.rpc('crm_sd_execute_escalation',params),'SD_ESCALATION_REPLAY');
        check(escalation.status==='recorded'&&replay.replayed&&escalation.id===replay.id,'SD_ESCALATION_IDEMPOTENT');
        await detail.getByRole('button',{name:'Atualizar histórico',exact:true}).click();
        await detail.getByRole('button',{name:'Registrar ciência — Primeira resposta',exact:true}).click();
        await detail.getByText('Ciência do escalonamento confirmada.',{exact:true}).waitFor({state:'visible'});
        const acknowledged=read(await db.rpc('crm_sd_ticket_detail_v2',{p_actor:actor.id,p_organization:org,p_ticket:ticket.id}),'SD_ESCALATION_ACK');
        check(acknowledged.escalations.some(e=>e.id===escalation.id&&e.acknowledged_by===actor.id)&&acknowledged.status==='new'&&acknowledged.sla_review.first_response.state==='overdue','SD_ESCALATION_ACK_PERSISTED');
        await page.getByLabel('Filtrar revisão de SLA').selectOption('attention');
        await page.getByRole('button',{name:'Abrir chamado '+ticket.ticket_number,exact:true}).waitFor({state:'visible'});
        await detail.getByLabel('Responsável pelo chamado').selectOption(actor.id);
        await detail.getByRole('button',{name:'Salvar responsável'}).click();
        await detail.getByText('Responsável atualizado.',{exact:true}).waitFor({state:'visible'});
        await detail.getByLabel('Nova situação').selectOption('in_progress');
        await detail.getByRole('button',{name:'Alterar situação'}).click();
        await detail.getByText('Situação atualizada.',{exact:true}).waitFor({state:'visible'});
        await detail.getByLabel('Comentário interno').fill('Comentário sintético persistido.');
        await detail.getByRole('button',{name:'Registrar comentário'}).click();
        await detail.getByText('Comentário interno registrado.',{exact:true}).waitFor({state:'visible'});
        await detail.getByLabel('Tipo de registro').selectOption('public');
        await detail.getByLabel('Registro de comunicação').fill('Comunicação sintética com cliente.');
        await detail.getByRole('button',{name:'Registrar comentário'}).click();
        await detail.getByText('Comunicação registrada.',{exact:true}).waitFor({state:'visible'});
        await detail.getByText(/Registro após o prazo/).first().waitFor({state:'visible'});
        await detail.getByLabel('Minutos trabalhados').fill('25');
        await detail.getByLabel('Descrição do trabalho').fill('Diagnóstico sintético concluído.');
        await detail.getByRole('button',{name:'Registrar tempo'}).click();
        await detail.getByText('Total: 25 minutos',{exact:true}).waitFor({state:'visible'});
        const articleTitle='Artigo Jornada '+suffix;
        await go(page,'/service-desk/knowledge');
        await page.getByLabel('Título',{exact:true}).fill(articleTitle);
        await page.getByLabel('Conteúdo',{exact:true}).fill('Procedimento sintético para diagnóstico.');
        await page.getByRole('button',{name:'Salvar',exact:true}).click();
        const article=page.getByRole('article').filter({has:page.getByRole('heading',{name:articleTitle,exact:true})});
        const articleMenu=article.getByRole('button',{name:'Ações do artigo '+articleTitle,exact:true});
        await articleMenu.click();
        await page.getByRole('menuitem',{name:'Mover para in_review',exact:true}).click();
        await article.getByText(/Estado: in_review/).waitFor({state:'visible'});
        await articleMenu.click();
        await page.getByRole('menuitem',{name:'Mover para published',exact:true}).click();
        await article.getByText(/Estado: published/).waitFor({state:'visible'});
        await go(page,'/service-desk');
        await page.getByRole('button',{name:'Abrir chamado '+ticket.ticket_number,exact:true}).click();
        await detail.getByLabel('Artigo publicado').selectOption({label:articleTitle});
        await detail.getByRole('button',{name:'Vincular artigo'}).click();
        await detail.getByText('Artigo vinculado.',{exact:true}).waitFor({state:'visible'});
        const attachmentName='qa-service-desk.txt',attachmentText='Synthetic private attachment '+suffix;
        await detail.getByLabel('Arquivo (PDF, PNG, JPEG ou TXT, até 5 MB)').setInputFiles({name:attachmentName,mimeType:'text/plain',buffer:Buffer.from(attachmentText)});
        await detail.getByRole('button',{name:'Enviar anexo'}).click();
        await detail.getByText('Anexo registrado.',{exact:true}).waitFor({state:'visible'});
        const stored=read(await db.rpc('crm_sd_ticket_detail_v2',{p_actor:actor.id,p_organization:org,p_ticket:ticket.id}),'SD_DETAIL');
        const file=stored.attachments.find(a=>a.filename===attachmentName);
        check(file&&file.file_size===Buffer.byteLength(attachmentText),'SD_ATTACHMENT_METADATA');
        const pathReceipt=read(await db.rpc('crm_sd_attachment_path_v1',{p_actor:actor.id,p_organization:org,p_attachment:file.id}),'SD_ATTACHMENT_PATH');
        const storedFile=read(await db.storage.from('documents').download(pathReceipt.object_key),'SD_ATTACHMENT_BYTES');
        check(await storedFile.text()===attachmentText,'SD_ATTACHMENT_BYTES_MATCH');
        const foreignFile=await db.rpc('crm_sd_attachment_path_v1',{p_actor:foreign.id,p_organization:otherOrg,p_attachment:file.id});
        check(!!foreignFile.error,'SD_ATTACHMENT_FOREIGN_DENIED');
        check(stored.status==='in_progress'&&stored.assignee_id===actor.id&&stored.total_minutes===25&&stored.comments.some(c=>c.body==='Comentário sintético persistido.')&&stored.time_entries.some(t=>t.description==='Diagnóstico sintético concluído.'),'SD_HISTORY_PERSISTED');
        check(stored.sla_review.first_response.state==='recorded_late'&&stored.comments.some(c=>c.body==='Comunicação sintética com cliente.'&&c.visibility==='public'),'SD_COMMUNICATION_REVIEW');
        check(stored.events.some(e=>e.event_type==='assignment_changed')&&stored.events.some(e=>e.event_type==='status_changed'),'SD_EVENT_PERSISTED');
        check(stored.knowledge.some(a=>a.title===articleTitle&&a.linked),'SD_ARTICLE_LINK_PERSISTED');
        const foreignAccess=await db.rpc('crm_sd_ticket_detail_v2',{p_actor:foreign.id,p_organization:otherOrg,p_ticket:ticket.id});
        check(!!foreignAccess.error,'SD_CROSS_TENANT_DETAIL');
        await go(other,'/service-desk');
        check(await other.getByText(title,{exact:false}).count()===0,'SD_CROSS_TENANT_LIST');
        await capture(page,'service-desk-persisted-history');
    });
    await scenario('mailbox-disconnect-preserves-crm-session-and-blocks-unbound-cursors',async()=>{
        check(page&&org,'DEPENDENCY');
        await go(page,'/inbox');
        await page.getByRole('heading',{name:'Conecte sua conta Office 365',exact:true}).waitFor({state:'visible'});
        const foreign=await page.request.post(base+'/api/email/disconnect',{headers:{origin:'https://untrusted.invalid','sec-fetch-site':'cross-site'}});
        check(foreign.status()===403,'MAIL_DISCONNECT_ORIGIN');
        const unbound=await page.request.post(base+'/api/email/page',{headers:{origin:base},data:{folder:'inbox',cursor:'unbound'}});
        check(unbound.status()===401,'MAIL_CURSOR_UNBOUND');
        const names=['crm_mail_connection','crm_provider_token','crm_refresh_token','crm_mail_binding','crm_mail_intent'];
        // Synthetic invalid cookies exercise the real clearing response without Graph.
        await page.context().addCookies(names.map(name=>({name,value:'synthetic-invalid',url:base,httpOnly:true})));
        const before=await page.context().cookies();
        check(names.every(name=>before.some(c=>c.name===name&&c.value==='synthetic-invalid')),'MAIL_DISCONNECT_FIXTURE');
        const response=await page.request.post(base+'/api/email/disconnect',{headers:{origin:base}});
        check(response.ok(),'MAIL_LOCAL_DISCONNECT');
        const receipt=await response.json();
        check(receipt.success&&receipt.disconnected&&receipt.providerRevoked===false,'MAIL_DISCONNECT_RECEIPT');
        const cookies=await page.context().cookies();
        check(!cookies.some(c=>['crm_mail_connection','crm_provider_token','crm_refresh_token','crm_mail_binding','crm_mail_intent'].includes(c.name)&&c.value),'MAIL_COOKIES_CLEARED');
        await go(page,'/pipeline');
        await go(page,'/inbox');
        await page.getByRole('heading',{name:'Conecte sua conta Office 365',exact:true}).waitFor({state:'visible'});
        await capture(page,'mailbox-local-disconnect');
    });
    await scenario('reporting-snapshot-real-scope-and-commercial-values',async()=>{
        check(page&&org&&otherOrg&&foreignDeal,'DEPENDENCY');
        const actor=await one(db.from('profiles').select('id').eq('organization_id',org).eq('email',adminAccount.email),'REPORT_ACTOR');
        const receipt=read(await db.rpc('crm_reporting_snapshot',{p_org:org,p_actor:actor.id,p_products:true}),'REPORT_RECEIPT');
        const source=read(await db.from('deals').select('id,value,stage,probability').eq('organization_id',org),'REPORT_SOURCE');
        check(receipt.success===true&&receipt.count===source.length&&receipt.count===receipt.deals.length,'REPORT_COMPLETE');
        check(receipt.deals.every(d=>source.some(s=>s.id===d.id&&Number(s.value)===d.value&&s.stage===d.stage&&Number(s.probability)===d.probability)),'REPORT_CANONICAL_VALUES');
        check(!receipt.deals.some(d=>d.id===foreignDeal.id),'REPORT_TENANT_SCOPE');
        await go(page,'/reports');
        check(await page.getByRole('heading',{name:'Acesso indisponível',exact:true}).count()===0,'REPORT_WORKSPACE_UNAVAILABLE');
        await page.getByRole('table',{name:'Oportunidades nos relatórios'}).waitFor({state:'visible'});
        check(await page.getByText(foreignDeal.title,{exact:true}).count()===0,'REPORT_BROWSER_SCOPE');
        await capture(page,'reporting-snapshot-real');
    });
    await scenario('commercial-recommendation-local-real-acceptance',async()=>{
        check(page&&org&&seedDeal,'DEPENDENCY');
        const actor=await one(db.from('profiles').select('id').eq('organization_id',org).eq('email',adminAccount.email),'RECOMMENDATION_ACTOR');
        const target=read(await db.from('deals').insert({organization_id:org,owner_id:actor.id,title:'Recomendação Jornada '+suffix,company:'Empresa sintética',stage:'qualification',value:100,probability:20,days_in_stage:20}).select('id').single(),'RECOMMENDATION_DEAL');
        const rpc=await db.rpc('crm_activity_recommendations',{p_org:org,p_actor:actor.id,p_deal:target.id,p_refresh:true});
        const generated=read(rpc,'RECOMMENDATION_GENERATED');
        check(generated.source==='commercial_rules_v1'&&generated.created===1&&generated.suggestions.length===1,'RECOMMENDATION_REAL_RULE');
        const id=generated.suggestions[0].id;
        await go(page,'/activities');
        await page.getByText('Recomendações comerciais',{exact:true}).waitFor({state:'visible'});
        // Resolve the exact row from its containing suggestion, never an arbitrary button.
        const row=page.locator('[data-recommendation-id="'+id+'"]');
        await row.waitFor({state:'visible'});
        const collapse=page.getByRole('button',{name:'Recolher recomendações comerciais',exact:true});
        check(await collapse.getAttribute('aria-expanded')==='true','RECOMMENDATION_EXPANDED_INITIAL');
        await collapse.focus();
        await page.keyboard.press('Enter');
        await row.waitFor({state:'hidden'});
        const expand=page.getByRole('button',{name:'Expandir recomendações comerciais',exact:true});
        check(await expand.getAttribute('aria-expanded')==='false','RECOMMENDATION_COLLAPSED');
        check(await expand.evaluate(el=>el===document.activeElement),'RECOMMENDATION_FOCUS_PRESERVED');
        await page.keyboard.press('Space');
        await row.waitFor({state:'visible'});
        check(await collapse.getAttribute('aria-expanded')==='true','RECOMMENDATION_EXPANDED_KEYBOARD');
        await row.getByRole('button',{name:'Aceitar e criar atividade'}).click();
        const stored=await persisted(()=>db.from('ai_activity_suggestions').select('status,accepted_activity_id').eq('organization_id',org).eq('id',id).eq('status','accepted'),'RECOMMENDATION_ACCEPT');
        const activity=await one(db.from('activities').select('id,deal_id,assignedTo,source').eq('organization_id',org).eq('id',stored.accepted_activity_id),'RECOMMENDATION_TASK');
        check(activity.deal_id===target.id&&activity.assignedTo===actor.id&&activity.source==='ai_suggestion','RECOMMENDATION_TASK_REAL');
        await capture(page,'recommendation-local-persisted');
    });
    for(const device of devices) for(const wanted of ['light','dark']) {
        const name=device.name+'-'+wanted;
        await scenario('editor-'+name,async()=>{
            check(page&&seedDeal,'DEPENDENCY');
            await page.setViewportSize(device);
            await go(page,'/pipeline/proposals/editor/'+seedDeal.id+(draft?'?sourceProposalId='+draft.id:''));
            await theme(page,wanted,true);
            await page.locator('[data-slot="proposal-editor"]').waitFor({state:'visible'});
            const panels=await page.locator('[data-slot="proposal-editor"]').evaluate(n=>{
                return [...n.querySelectorAll(':scope > header, :scope > div > aside, :scope > div > section')].every(e=>{
                    const b=e.getBoundingClientRect(); return b.width>0&&b.left>=-1&&b.right<=innerWidth+1;
                });
            });
            check(panels,'EDITOR_PANELS_CLIPPED');
            await page.getByRole('button',{name:'Próxima seção'}).click();
            await page.getByRole('button',{name:'Seção anterior'}).click();
            await audit(page,'editor-'+name);
            return { primaryButton: await assertEditorPrimaryButton(page) };
        });
        await scenario('public-proposal-'+name,async()=>{
            check(external&&sentProposal,'DEPENDENCY');
            await external.setViewportSize(device);
            await go(external,'/proposals/public/'+sentProposal.public_token);
            await external.locator('[data-slot="public-proposal"]').waitFor({state:'visible'});
            await theme(external,wanted,false);
            await external.locator('#proposal-cover-page').waitFor({state:'visible'});
            check(await external.getByRole('button',{name:'Assinar Proposta'}).count()===0,'SIGNATURE_NOT_ALLOWED');
            await audit(external,'public-proposal-'+name);
        });
        await scenario('customer-portal-'+name,async()=>{
            check(external&&room,'DEPENDENCY');
            await external.setViewportSize(device);
            await go(external,'/portal/'+room.access_token);
            await external.locator('[data-slot="customer-portal"]').waitFor({state:'visible'});
            await theme(external,wanted,false);
            await external.getByText(seedDeal.title,{exact:true}).first().waitFor({state:'visible'});
            await audit(external,'customer-portal-'+name);
        });
    }
    await scenario('portal-empty-product-and-owner-state',async()=>{
        check(external&&emptyRoom,'DEPENDENCY');
        await external.setViewportSize({width:390,height:844});
        await go(external,'/portal/'+emptyRoom.access_token);
        await external.getByText('Os detalhes dos itens serão adicionados em breve.',{exact:true}).waitFor({state:'visible'});
        await external.getByText('Responsável não informado',{exact:true}).last().waitFor({state:'visible'});
        await audit(external,'portal-empty');
    });
    await scenario('public-proposal-loading-and-invalid-ui',async()=>{
        check(external&&sentProposal,'DEPENDENCY');
        const unknown=token();
        await external.route('**/api/proposals/public/*',async route=>{
            // Delay the actual localhost request; never fulfill it with fake data.
            await new Promise(resolve=>setTimeout(resolve,1600)); await route.continue();
        });
        await external.goto(base+'/proposals/public/'+unknown,{waitUntil:'domcontentloaded'});
        await external.getByRole('status').filter({hasText:'Carregando proposta'}).waitFor({state:'visible'});
        await capture(external,'public-proposal-loading');
        await external.getByRole('heading',{name:'Proposta Não Encontrada'}).waitFor({state:'visible'});
        await audit(external,'public-proposal-invalid');
        await external.unroute('**/api/proposals/public/*');
    });
} finally {
    for(const ctx of contexts) await ctx.close().catch(()=>{});
    await browser.close();
    result.coverage=evaluateProductCoverage(result.checks);
    await writeFile(resolve(evidence,'results.json'),JSON.stringify(result,null,2)+'\n');
}
console.log('CRM_PRODUCT_QA_RESULT='+JSON.stringify({sha,passed:result.checks.filter(x=>x.status==='passed').length,failed:result.checks.filter(x=>x.status==='failed').length}));
console.log('CRM_PRODUCT_QA_COVERAGE='+JSON.stringify(result.coverage));
if(result.failures.length||!result.coverage.pass) process.exitCode=1;
