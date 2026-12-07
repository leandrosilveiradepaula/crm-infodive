#!/usr/bin/env node
/**
 * Browser audit for actual CRM components rendered with synthetic data and real
 * project CSS. Never reads GitHub environments, CRM credentials or Supabase.
 * It is only a preflight; the protected authenticated E2E remains mandatory.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { inspectTypographyControls } from './typography-control-probe.mjs';
// QA uses a pinned isolated browser runtime; never mutate the compiled app's node_modules.
const { chromium } = await import(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');

const repo = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const base = 'http://127.0.0.1:4178';
const chrome = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
if (!chrome || !existsSync(chrome)) throw new Error('Chrome is unavailable on QA runner.');
const vite = spawn(process.execPath, [resolve(repo, 'node_modules/vite/bin/vite.js'), '--config', resolve(repo, 'test/e2e/component-qa/vite.config.mjs')], {
    cwd: repo, env: process.env, stdio: ['ignore', 'pipe', 'pipe'],
});
let serverOutput = '';
for (const stream of [vite.stdout, vite.stderr]) stream.on('data', chunk => { serverOutput = (serverOutput + chunk.toString()).slice(-3000); });
let browser;
let failingCombinations = 0;
try {
    let ready = false;
    for (let i = 0; i < 120; i++) {
        if (vite.exitCode !== null) throw new Error('Synthetic QA server exited: ' + serverOutput);
        try { const r = await fetch(base); if (r.ok) { ready = true; break; } } catch {}
        await pause(250);
    }
    if (!ready) throw new Error('Synthetic QA server failed to start: ' + serverOutput);
    browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox'] });
    for (const theme of ['light', 'dark']) {
        for (const viewport of [{ width: 1366, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
            const page = await browser.newPage({ viewport, reducedMotion: 'no-preference' });
            const browserErrors = [];
            page.on('pageerror', error => {
                if (browserErrors.length < 5) browserErrors.push('pageerror:' + error.name + ':' + error.message.slice(0, 450));
            });
            page.on('console', message => {
                if (message.type() === 'error' && browserErrors.length < 5) {
                    browserErrors.push('console:' + message.text().slice(0, 450));
                }
            });
            try {
                await page.goto(base + '/?theme=' + theme, { waitUntil: 'networkidle' });
                try {
                    await page.waitForFunction(() => (document.body.textContent || '').includes('Nenhuma sugestão ativa') &&
                        (document.body.textContent || '').includes('Reativar oportunidade fictícia') &&
                        (document.body.textContent || '').includes('Visão Geral de Metas') &&
                        (document.body.textContent || '').includes('Follow-up QA fictício'), null, { timeout: 15000 });
                } catch {
                    const flags = await page.evaluate(() => ({
                        suggestions: (document.body.textContent || '').includes('Nenhuma sugestão ativa'),
                        active: (document.body.textContent || '').includes('Reativar oportunidade fictícia'),
                        goals: (document.body.textContent || '').includes('Visão Geral de Metas'),
                        automations: (document.body.textContent || '').includes('Follow-up QA fictício'),
                    }));
                    throw new Error('Synthetic components not mounted: flags=' + JSON.stringify(flags) +
                        ' browserErrors=' + JSON.stringify(browserErrors) + ' vite=' + serverOutput.slice(-1200));
                }
                const mail = page.getByRole('region', {name: 'Componentes de e-mail sintéticos'});
                await mail.getByRole('button', {name: /Mensagem fictícia 2/}).first().click();
                await mail.getByRole('heading', {name: 'Mensagem fictícia 2', exact: true}).waitFor({state: 'visible'});
                const mailLayout = await mail.evaluate(node => {
                    const list = node.querySelector('.ds-mail-list-pane');
                    const reader = node.querySelector('.ds-mail-reading-pane');
                    const scroll = node.querySelector('.ds-mail-message-scroll');
                    const bounds = reader.getBoundingClientRect();
                    return bounds.width > 0 && bounds.left >= -1 && bounds.right <= innerWidth + 1 &&
                        (innerWidth < 1024 ? getComputedStyle(list).display === 'none' : getComputedStyle(scroll).overflowY === 'auto');
                });
                if (!mailLayout) throw new Error('Synthetic mailbox layout is not responsive');
                if (viewport.width < 1024) await mail.getByRole('button', {name: 'Voltar', exact:true}).click();
                const typography = await page.evaluate(inspectTypographyControls);
                const select = page.locator('[data-qa-type="select"]');
                await select.focus();
                await select.press('ArrowDown');
                const keyboard = await select.inputValue() === 'second';
                await select.selectOption('first');
                await page.emulateMedia({ forcedColors: 'active' });
                const forcedColors = await select.evaluate(el => getComputedStyle(el).appearance === 'auto' && !!el.nextElementSibling && getComputedStyle(el.nextElementSibling).display === 'none');
                await page.emulateMedia({ forcedColors: 'none' });
                // Audit the actual shared outline primitive in normal and hover states.
                // The surface must resolve to an opaque semantic token, not a layered
                // alpha background; continue to require the unfiltered axe report.
                const outline = page.locator('[data-qa-outline="true"]');
                const inspectOutline = (element, hovered) => {
                    const canvas = document.createElement('canvas');
                    canvas.width = canvas.height = 1;
                    const ctx = canvas.getContext('2d', {willReadFrequently: true});
                    if (!ctx) return {pass: false, reason: 'CANVAS_UNAVAILABLE'};
                    const rgba = color => {
                        ctx.clearRect(0, 0, 1, 1);
                        ctx.fillStyle = 'rgba(0,0,0,0)';
                        ctx.fillStyle = color;
                        ctx.fillRect(0, 0, 1, 1);
                        return [...ctx.getImageData(0, 0, 1, 1).data];
                    };
                    const luminance = rgb => rgb.slice(0, 3).map(c => {
                        const v = c / 255;
                        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
                    }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
                    const css = getComputedStyle(element);
                    const bg = rgba(css.backgroundColor), fg = rgba(css.color);
                    const probe = document.createElement('span');
                    probe.style.backgroundColor = hovered ? 'var(--accent)' : 'var(--surface-raised)';
                    probe.style.color = hovered ? 'var(--accent-foreground)' : 'var(--foreground)';
                    element.parentElement.appendChild(probe);
                    const expected = getComputedStyle(probe);
                    const expectedBg = rgba(expected.backgroundColor), expectedFg = rgba(expected.color);
                    probe.remove();
                    const a = luminance(bg), b = luminance(fg);
                    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
                    const matches = (x, y) => x.every((v, i) => v === y[i]);
                    return {pass: element.matches(':hover') === hovered && bg[3] === 255 && fg[3] === 255 &&
                        Number(css.opacity) === 1 && ratio >= 4.5 && matches(bg, expectedBg) && matches(fg, expectedFg),
                        ratio: Math.round(ratio * 100) / 100, alpha: bg[3], hovered};
                };
                await outline.scrollIntoViewIfNeeded();
                await page.mouse.move(0, 0);
                await page.waitForTimeout(200);
                const outlineNormal = await outline.evaluate(inspectOutline, false);
                await outline.hover();
                await page.waitForTimeout(200);
                const outlineHover = await outline.evaluate(inspectOutline, true);
                await page.mouse.move(0, 0);
                await page.waitForTimeout(200);
                const outlinePass = outlineNormal.pass && outlineHover.pass;
                const typePass = typography.checked === 8 && !typography.failures.length && keyboard && forcedColors;
                const viewportName = viewport.width === 390 ? 'mobile' : viewport.width === 768 ? 'tablet' : 'desktop';
                process.stdout.write('CRM_B4_SYNTHETIC_TYPOGRAPHY=' + JSON.stringify({
                    theme, viewport: viewportName, result: typePass ? 'PASS' : 'FAIL', ...typography, keyboard, forcedColors,
                }) + '\n');
                process.stdout.write('CRM_B4_SYNTHETIC_OUTLINE=' + JSON.stringify({theme, viewport: viewportName, result: outlinePass ? 'PASS' : 'FAIL', normal: outlineNormal, hover: outlineHover}) + '\n');
                await page.addScriptTag({ path: (process.env.CRM_QA_AXE_MIN_PATH || require.resolve('axe-core/axe.min.js')) });
                const result = await page.evaluate(async () => {
                    const report = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
                    const diagnose = node => {
                        const target = Array.isArray(node.target) ? node.target[0] : null;
                        let element = null;
                        try { if (typeof target === 'string') element = document.querySelector(target); } catch {}
                        if (!element) return { resolved: false };
                        const region = element.closest('section[aria-label]')?.getAttribute('aria-label') || 'other';
                        const safeRegions = new Set([
                            'Sugestões vazias', 'Sugestões presentes', 'Líderes de desempenho',
                            'Campos em ambos os temas', 'Contrato tipográfico dos controles', 'Indicadores de desempenho sintéticos', 'Navegação de vendas responsiva',
                            'Resumo compartilhado dos módulos', 'Cards reais de leads e contatos fictícios',
                            'Estados vazios dos módulos', 'Abas de metas e comissões mobile',
                            'Prévia real do sistema de design', 'Metas reais com dados sintéticos',
                            'Automações reais com dados sintéticos',
                        ]);
                        const styles = [];
                        for (let e = element, depth = 0; e && depth < 4; e = e.parentElement, depth++) {
                            const s = getComputedStyle(e);
                            styles.push({
                                tag: e.tagName.toLowerCase().slice(0, 12),
                                color: s.color.slice(0, 80),
                                background: s.backgroundColor.slice(0, 80),
                                opacity: s.opacity.slice(0, 8),
                                classes: Array.from(e.classList).filter(x => /^(text-|bg-|opacity-|animate-|dark:|group-hover:)/.test(x)).slice(0, 8),
                            });
                        }
                        return { resolved: true, region: safeRegions.has(region) ? region : 'other', styles };
                    };
                    return {
                        violations: report.violations.map(x => ({ rule: x.id, count: x.nodes.length, samples: x.nodes.slice(0, 6).map(diagnose) })),
                        incomplete: report.incomplete.map(x => ({ rule: x.id, count: x.nodes.length, samples: x.nodes.slice(0, 6).map(diagnose) })),
                    };
                });
                const issueCount = result.violations.length + result.incomplete.length;
                process.stdout.write('CRM_B4_SYNTHETIC_AXE=' + JSON.stringify({
                    theme, viewport: viewportName,
                    result: issueCount ? 'FAIL' : 'PASS', ...result,
                }) + '\n');
                // Open the actual card menu and a real nested shared dialog.
                // The previous closed-state audit did not exercise this focus boundary.
                const checkMenu = async (trigger, label, nested) => {
                    await trigger.scrollIntoViewIfNeeded();
                    await trigger.focus(); await trigger.press('Enter');
                    const menu=page.getByRole('menu',{name:label,exact:true});
                    await menu.waitFor({state:'visible'});
                    await page.waitForTimeout(300);
                    const interaction=await menu.evaluate(node=>{
                        const r=node.getBoundingClientRect();
                        let isolated=true;
                        for(let current=node;current&&current!==document.body;current=current.parentElement){
                            if(!current.parentElement)break;
                            for(const sibling of current.parentElement.children){
                                if(sibling===current||!(sibling instanceof HTMLElement)||/^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName))continue;
                                if(!sibling.inert)isolated=false;
                            }
                        }
                        return {isolated,focus:node.contains(document.activeElement),fits:r.width>0&&r.height>0&&r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,insideDialog:!!node.closest('[role="dialog"]')};
                    });
                    const audit=await page.evaluate(async()=>{
                        window.axe.reset();
                        const report=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa']}});
                        return {violations:report.violations.map(rule=>({id:rule.id,count:rule.nodes.length})),incomplete:report.incomplete.map(rule=>({id:rule.id,count:rule.nodes.length}))};
                    });
                    await page.keyboard.press('Escape'); await menu.waitFor({state:'hidden'});
                    await page.waitForFunction(name=>document.activeElement?.getAttribute('aria-label')===name,label);
                    const restored=await trigger.evaluate(node=>!node.closest('[inert]'));
                    const pass=interaction.isolated&&interaction.focus&&interaction.fits&&interaction.insideDialog===nested&&restored&&!audit.violations.length&&!audit.incomplete.length;
                    process.stdout.write('CRM_B4_SYNTHETIC_ROW_MENU='+JSON.stringify({theme,viewport:viewportName,nested,result:pass?'PASS':'FAIL',interaction,restored,...audit})+'\n');
                    return pass;
                };
                const cardLabel='Ações do lead Contato QA de teste';
                const cardPass=await checkMenu(page.getByRole('button',{name:cardLabel,exact:true}),cardLabel,false);
                const editorOpener=page.locator('[data-qa-dialog-opener="true"]');
                const closedAssociation=await editorOpener.evaluate(button=>button.getAttribute('aria-expanded')==='false' && !button.hasAttribute('aria-controls') && button.getAttribute('aria-haspopup')==='dialog');
                if (!closedAssociation) throw Error('CRM_DIALOG_CLOSED_CONTROL_ASSOCIATION');
                await editorOpener.click();
                const dialog=page.getByRole('dialog',{name:'Editor sintético de registro',exact:true});
                await dialog.waitFor({state:'visible'});
                const openAssociation=await editorOpener.evaluate(button=>{
                    const id=button.getAttribute('aria-controls');
                    return button.getAttribute('aria-expanded')==='true' && !!id && document.getElementById(id)?.getAttribute('role')==='dialog';
                });
                if (!openAssociation) throw Error('CRM_DIALOG_OPEN_CONTROL_ASSOCIATION');
                const nestedLabel='Ações do registro sintético';
                const nestedTrigger=dialog.getByRole('button',{name:nestedLabel,exact:true});
                const nestedPass=await checkMenu(nestedTrigger,nestedLabel,true);
                await nestedTrigger.press('Enter');
                await dialog.getByRole('menuitem',{name:'Selecionar registro',exact:true}).click();
                await dialog.getByText('Seleções: 1',{exact:true}).waitFor({state:'visible'});
                await page.keyboard.press('Escape'); await dialog.waitFor({state:'hidden'});
                await page.waitForFunction(()=>{
                    const button=document.activeElement;
                    return button?.textContent?.trim()==='Abrir editor sintético de registro' && button.getAttribute('aria-expanded')==='false' && !button.hasAttribute('aria-controls');
                });
                if (issueCount || !typePass || !outlinePass || !cardPass || !nestedPass) failingCombinations += 1;
            } finally { await page.close(); }
        }
    }
    if (failingCombinations) {
        throw new Error('Synthetic browser typography, outline contrast, row menu or WCAG A/AA failed in ' + failingCombinations + ' combinations; protected approval is blocked.');
    }
} finally {
    if (browser) await browser.close();
    vite.kill('SIGTERM');
}
