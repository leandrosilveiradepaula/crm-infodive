import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { verifyVercelPreview } from './verify-vercel-preview.mjs';
import { opportunityPlacementFailure } from './opportunity-placement.mjs';
import { rowMenuAccessibilityDisposition } from './row-menu-accessibility.mjs';

const require = createRequire(import.meta.url);
const REQUIRED_ENV = ['CRM_E2E_BASE_URL', 'CRM_E2E_TEST_TARGET'];
const defaultRoutes = [
    '/dashboard', '/pipeline', '/leads', '/contacts', '/customers', '/activities',
    '/contracts', '/proposals', '/products', '/sales', '/sales-orders',
    '/reports', '/goals', '/goals-commissions', '/automations', '/inbox',
    '/service-desk', '/service-desk/knowledge', '/integrations', '/settings',
    '/price-lists', '/design-preview',
];
const viewports = [
    { name: 'desktop', width: 1440, height: 960 },
    { name: 'mobile', width: 390, height: 844 },
];

function skip(message) {
    if (process.env.CRM_E2E_ENFORCE_PASS === 'true') {
        process.stderr.write(`E2E_AUTHENTICATED_SMOKE=BLOCKED: ${message}\n`);
        process.exit(2);
    }
    process.stdout.write(`E2E_AUTHENTICATED_SMOKE=SKIPPED: ${message}\n`);
    process.exit(0);
}

function fail(message) {
    process.stderr.write(`E2E_AUTHENTICATED_SMOKE=FAILED: ${message}\n`);
    process.exitCode = 1;
}

function parseAccounts() {
    const inline = ['CRM_E2E_EMAIL', 'CRM_E2E_PASSWORD'].map((name) => process.env[name]);
    const hasInline = inline.some(Boolean);
    const hasAllInline = inline.every(Boolean);
    if (hasInline && !hasAllInline) throw new Error('Both CRM_E2E_EMAIL and CRM_E2E_PASSWORD are required together.');

    const credentialsFile = process.env.CRM_E2E_ACCOUNTS_FILE;
    if (Number(Boolean(credentialsFile)) + Number(Boolean(process.env.CRM_E2E_ACCOUNTS_JSON)) + Number(hasInline) > 1) {
        throw new Error('Provide exactly one E2E account source: protected file, protected JSON secret or single account.');
    }
    if (credentialsFile || process.env.CRM_E2E_ACCOUNTS_JSON) {
        // The auto-provisioner creates this file mode 0600 in a disposable,
        // permission-0700 directory under the protected CI runner temp path.
        let source = process.env.CRM_E2E_ACCOUNTS_JSON;
        if (credentialsFile) {
            const stat = statSync(credentialsFile);
            if (!stat.isFile() || (stat.mode & 0o077) !== 0) {
                throw new Error('Ephemeral E2E credentials file must be a private regular file.');
            }
            source = readFileSync(credentialsFile, 'utf8');
        }
        const accounts = JSON.parse(source);
        if (!Array.isArray(accounts) || accounts.length === 0) throw new Error('CRM_E2E_ACCOUNTS_JSON must contain at least one account.');
        return accounts.map((account, index) => ({
            label: `profile-${index + 1}`,
            email: account.email,
            password: account.password,
            routes: account.routes ?? defaultRoutes,
        }));
    }
    if (hasAllInline) {
        return [{
            label: 'profile-1',
            email: process.env.CRM_E2E_EMAIL,
            password: process.env.CRM_E2E_PASSWORD,
            routes: process.env.CRM_E2E_ROUTES?.split(',').map((route) => route.trim()).filter(Boolean) ?? defaultRoutes,
        }];
    }
    skip('No legitimate test account was supplied. Set test-only CRM_E2E_EMAIL/CRM_E2E_PASSWORD or CRM_E2E_ACCOUNTS_JSON through protected CI secrets.');
}

function validateEnvironment() {
    const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
    if (missing.length) skip(`Missing ${missing.join(', ')}. No authenticated target was contacted.`);

    const target = new URL(process.env.CRM_E2E_BASE_URL);
    if (target.username || target.password) throw new Error('CRM_E2E_BASE_URL must not contain credentials.');
    const local = ['localhost', '127.0.0.1', '::1'].includes(target.hostname);
    if (local && !['http:', 'https:'].includes(target.protocol)) throw new Error('Local targets must use HTTP or HTTPS.');
    if (!local && target.protocol !== 'https:') throw new Error('Remote targets must use HTTPS.');
    if (process.env.CRM_E2E_TEST_TARGET !== 'isolated') throw new Error('CRM_E2E_TEST_TARGET must be exactly "isolated".');
    if (!local && (!process.env.CRM_E2E_PREVIEW_SHA || !process.env.CRM_E2E_DEPLOYMENT_ID)) {
        throw new Error('Remote test targets require CRM_E2E_PREVIEW_SHA and CRM_E2E_DEPLOYMENT_ID for auditable evidence.');
    }
    if (!local && (!process.env.CRM_E2E_EXPECTED_SHA || process.env.CRM_E2E_EXPECTED_SHA !== process.env.CRM_E2E_PREVIEW_SHA)) {
        throw new Error('Remote Preview SHA must match CRM_E2E_EXPECTED_SHA, supplied independently by the protected CI job.');
    }
    return { baseUrl: target, local };
}

async function loadPlaywright() {
    const moduleName = process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core';
    try {
        return await import(moduleName);
    } catch {
        throw new Error('Playwright is unavailable. Provide PLAYWRIGHT_CORE_PATH from the isolated QA toolchain; do not add credentials or bypass authentication.');
    }
}

function axeSource() {
    try {
        return readFile(process.env.CRM_QA_AXE_MIN_PATH || require.resolve('axe-core/axe.min.js'), 'utf8');
    } catch {
        throw new Error('axe-core is unavailable in the QA toolchain.');
    }
}

function routeUrl(baseUrl, route) {
    if (typeof route !== 'string' || (route !== '/login' && !defaultRoutes.includes(route))) throw new Error('E2E route is not an authorized login/dashboard route.');
    const url = new URL(route, baseUrl);
    if (url.origin !== baseUrl.origin) throw new Error('E2E route must remain on the authorized target origin.');
    return url.toString();
}

async function setTheme(page, theme, verifyPersistence = false) {
    const wantDark = theme === 'dark';
    const dark = await page.locator('html').evaluate(element => element.classList.contains('dark'));
    // The former 100ms wait sampled CSS halfway through 500–700ms dark/light
    // transitions, producing false axe violations/incomplete results.
    if (dark !== wantDark) await page.getByTitle('Alternar Tema').click();
    try {
        await page.waitForFunction(
            expectedDark => document.documentElement.classList.contains('dark') === expectedDark,
            wantDark,
            { timeout: 5_000 },
        );
    } catch {
        // Bounded, non-sensitive diagnostic: a failing save must not be hidden
        // by forcing a class on the document in the QA runner.
        const signal = await page.evaluate(() => ({
            dark: document.documentElement.classList.contains('dark'),
            saveState: ['saving', 'saved', 'failed'].includes(document.documentElement.dataset.themeSaveState)
                ? document.documentElement.dataset.themeSaveState : 'unobserved',
        }));
        throw new Error('CRM_THEME_PERSISTENCE_BLOCKED: wantedDark=' + wantDark +
            ', renderedDark=' + signal.dark + ', saveState=' + signal.saveState);
    }
    if (verifyPersistence) {
        if (dark !== wantDark) {
            await page.waitForFunction(
                () => ['saved', 'failed'].includes(document.documentElement.dataset.themeSaveState),
                null,
                { timeout: 8_000 },
            );
            const status = await page.locator('html').getAttribute('data-theme-save-state');
            if (status !== 'saved') {
                throw new Error('CRM_THEME_SAVE_NOT_CONFIRMED: server action did not verify the profile write.');
            }
        }
        // A new authenticated request MUST read the preference from the server,
        // rather than relying on a client-only temporary CSS class.
        await page.reload({ waitUntil: 'networkidle' });
        const persistedDark = await page.locator('html').evaluate(element => element.classList.contains('dark'));
        if (persistedDark !== wantDark) {
            throw new Error('CRM_THEME_READ_AFTER_WRITE_FAILED: profile preference did not survive reload.');
        }
    }
    // Wait for actual styles and fonts, not just the HTML theme class. This is
    // deterministic visual stabilization; axe rules remain unchanged.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(900);
}

const skipNavigationProofs = new WeakMap();

async function assertSkipNavigation(page) {
    const link = page.locator('[data-slot="crm-skip-navigation"]');
    await link.focus();
    const usable = await link.evaluate(node => {
        const shell = node.closest('[data-slot="crm-dashboard-shell"]');
        const bounds = node.getBoundingClientRect();
        const visible = candidate => candidate instanceof HTMLElement && candidate.tabIndex >= 0 &&
            !candidate.matches(':disabled') && !candidate.closest('[inert], [aria-hidden="true"]') &&
            candidate.getClientRects().length > 0 && getComputedStyle(candidate).visibility === 'visible';
        const first = shell && [...shell.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')].find(visible);
        return first === node && document.activeElement === node && node.getAttribute('href') === '#crm-workspace-content' &&
            bounds.width > 1 && bounds.height > 1 && bounds.left >= 0 && bounds.top >= 0 &&
            bounds.right <= innerWidth && bounds.bottom <= innerHeight;
    });
    if (!usable) throw Error('CRM_SKIP_NAVIGATION_NOT_REACHABLE');
    await link.press('Enter');
    const reached = await page.locator('#crm-workspace-content').evaluate(node =>
        document.activeElement === node && !node.closest('[inert], [aria-hidden="true"]') &&
        !!node.closest('main') && !node.closest('header, nav'));
    if (!reached) throw Error('CRM_SKIP_NAVIGATION_TARGET_NOT_FOCUSED');
    skipNavigationProofs.set(page, new URL(page.url()).pathname);
}

async function assertKeyboardFocus(page) {
    // Theme toggling may leave focus on the last enabled control. Start at a
    // visible navigation anchor, then use actual forward and reverse Tab.
    const desktopAnchor = page.locator('#crm-sidebar a').first();
    const mobileAnchor = page.locator('[data-slot="crm-mobile-menu-trigger"]');
    const anchor = await desktopAnchor.isVisible() ? desktopAnchor : mobileAnchor;
    await anchor.focus();
    const start = await anchor.elementHandle();
    if (!start) throw new Error('CRM_FINAL_KEYBOARD_ANCHOR_MISSING');
    try {
        await page.keyboard.press('Tab');
        const target = await page.evaluateHandle(() => document.activeElement);
        try {
            const focus = await target.evaluate((element, previous) => {
                if (!(element instanceof HTMLElement) || element === previous ||
                    element === document.body || !element.matches(':focus-visible')) return false;
                const style = getComputedStyle(element);
                const bounds = element.getBoundingClientRect();
                return bounds.width > 0 && bounds.height > 0 &&
                    bounds.right > 0 && bounds.left < innerWidth &&
                    bounds.bottom > 0 && bounds.top < innerHeight &&
                    style.visibility === 'visible' && !element.closest('[inert]');
            }, start);
            if (!focus) throw new Error('CRM_FINAL_KEYBOARD_FOCUS_TARGET');
            // A permanent decorative shadow cannot satisfy this check: compare
            // the same real control with and without keyboard focus.
            await page.waitForTimeout(250);
            const readIndicator = element => {
                const style = getComputedStyle(element);
                return { outline: style.outlineStyle + ' ' + style.outlineWidth + ' ' + style.outlineColor,
                    shadow: style.boxShadow };
            };
            const active = await target.evaluate(readIndicator);
            await page.keyboard.press('Shift+Tab');
            if (!(await start.evaluate(element => document.activeElement === element &&
                element.matches(':focus-visible')))) throw new Error('CRM_FINAL_KEYBOARD_REVERSE');
            await page.waitForTimeout(250);
            const inactive = await target.evaluate(readIndicator);
            const focusChanged = active.outline !== inactive.outline || active.shadow !== inactive.shadow;
            const visibleIndicator = !active.outline.startsWith('none') || active.shadow !== 'none';
            if (!focusChanged || !visibleIndicator) throw new Error('CRM_FINAL_KEYBOARD_INDICATOR_MISSING');
        } finally { await target.dispose(); }
    } finally { await start.dispose(); }
}

/**
 * Ensure the real dashboard drag handles are keyboard-operable and their
 * ARIA IDREFs resolve. axe-core may report this rule as incomplete rather
 * than a violation when an externally generated description ID is missing.
 * Do not log element text, ARIA values, account details or selectors.
 */
async function assertDashboardVisualHierarchy(page) {
    const result = await page.evaluate(() => {
        const grid = document.querySelector('.ds-dashboard-grid');
        const order = grid ? Array.from(grid.children).map(node => node.getAttribute('data-qa-region')).filter(Boolean) : [];
        const expected = ['dashboard-stats-widget','chart','funnel','tasks','recent_deals','performers','health','ai_actions','ai_suggestions'];
        const widgets = grid ? Array.from(grid.children).filter(node => node.hasAttribute('data-qa-region')) : [];
        const boxes = widgets.map(node=>node.getBoundingClientRect());
        const noOverlap = boxes.every((box,index)=>boxes.slice(index+1).every(other=>
            Math.min(box.right,other.right)-Math.max(box.left,other.left)<=1 ||
            Math.min(box.bottom,other.bottom)-Math.max(box.top,other.top)<=1));
        const panels = ['tasks','recent_deals','performers'].map(id=>grid?.querySelector('[data-qa-region="'+id+'"] [data-slot="dashboard-widget-content"] > .ds-dashboard-widget'));
        const intrinsicPanels = panels.every(panel=>{
            if(!panel)return false;
            const box=panel.getBoundingClientRect(), style=getComputedStyle(panel);
            const children=Array.from(panel.children).filter(node=>node.getClientRects().length);
            const bottom=Math.max(box.top,...children.map(node=>node.getBoundingClientRect().bottom));
            const unused=box.bottom-bottom-parseFloat(style.paddingBottom)-parseFloat(style.borderBottomWidth);
            return unused<=16&&panel.scrollHeight<=panel.clientHeight+1;
        });
        const band=grid?.querySelector('[data-qa-region="stats"][data-presentation="band"]');
        const tiles=band?Array.from(band.querySelectorAll('[data-slot="stats-tile"]')):[];
        const tasks=grid?.querySelector('[data-slot="dashboard-task-list"]');
        const taskRows=tasks?Array.from(tasks.querySelectorAll('[data-slot="dashboard-task-row"]')):[];
        const chart=grid?.querySelector('[data-qa-region="chart"]');
        const funnel=grid?.querySelector('[data-qa-region="funnel"]');
        const desktop=innerWidth>=1280;
        const pair=(first,second)=>!!first&&!!second&&Math.abs(first.getBoundingClientRect().top-second.getBoundingClientRect().top)<=2;
        const sidebar = document.querySelector('#crm-sidebar');
        const rail = sidebar?.firstElementChild;
        const plot = document.querySelector('[data-slot="dashboard-sales-plot"][data-empty="true"]');
        return {
            defaultOrder:JSON.stringify(order)===JSON.stringify(expected),
            contentSized:!!grid&&getComputedStyle(grid).alignItems==='start'&&intrinsicPanels,
            noOverlap,
            summaryBand:tiles.length===4&&band.scrollWidth<=band.clientWidth+1,
            taskPreview:!!tasks&&taskRows.length<=4&&tasks.scrollHeight<=tasks.clientHeight+1&&getComputedStyle(tasks).overflowY==='visible',
            desktopPairs:!desktop||(pair(chart,funnel)&&chart.getBoundingClientRect().width>funnel.getBoundingClientRect().width&&pair(grid.querySelector('[data-qa-region="tasks"]'),grid.querySelector('[data-qa-region="recent_deals"]'))),
            cleanView:document.querySelector('[data-slot="sales-dashboard"]')?.getAttribute('data-dashboard-mode')==='view'&&!document.querySelector('[data-rfd-drag-handle-draggable-id]'),
            railOnly: innerWidth < 1024 || (!!sidebar && !!rail && sidebar.getAttribute('data-desktop-rail-only') === 'true' && Math.abs(sidebar.getBoundingClientRect().width - rail.getBoundingClientRect().width) <= 2),
            emptyPlotCompact: !plot || (!plot.querySelector('.recharts-wrapper') && plot.getBoundingClientRect().height < 240)
        };
    });
    if (Object.values(result).some(value => !value)) {
        throw new Error('CRM_DASHBOARD_VISUAL_HIERARCHY ' + JSON.stringify(result));
    }
}

/** Verify the real record-card grid in all supported viewport widths. */
async function assertDirectoryCardGrid(page, expected) {
    const grid=page.locator('[data-slot="directory-card-grid"]');
    await grid.waitFor({state:'visible'});
    const result=await grid.evaluate((node,expected)=>{
        const css=getComputedStyle(node);
        const root=getComputedStyle(document.documentElement);
        const raw=root.getPropertyValue('--ds-workspace-grid-gap').trim();
        const gap=raw.endsWith('rem')?parseFloat(raw)*parseFloat(root.fontSize):raw.endsWith('px')?parseFloat(raw):NaN;
        const columns=innerWidth>=1280?4:innerWidth>=1024?3:innerWidth>=768?2:1;
        const children=Array.from(node.children);
        const bounds=node.getBoundingClientRect();
        return css.display==='grid'&&css.gridTemplateColumns.split(' ').length===columns&&
            Number.isFinite(gap)&&Math.abs(parseFloat(css.columnGap)-gap)<1&&
            children.length===expected&&bounds.left>=-1&&bounds.right<=innerWidth+1&&
            node.scrollWidth<=node.clientWidth+1&&children.every(child=>{
                const box=child.getBoundingClientRect();
                return box.width>0&&box.left>=bounds.left-1&&box.right<=bounds.right+1;
            });
    },expected);
    if(!result)throw new Error('CRM_DIRECTORY_SHARED_GRID_LAYOUT');
}

/** Validate the actual shared controls without changing filters or records. */
async function assertSharedFilterComposition(page, route) {
    if (!['/leads','/customers','/contacts','/products','/activities','/contracts','/pipeline','/service-desk','/automations'].includes(route)) return;
    const bar=page.locator('[data-slot="crm-filter-bar"]').filter({has:page.locator('[data-slot="filter-search"]')});
    await bar.waitFor({state:'visible'});
    const result=await bar.evaluate(async (node, route)=>{
        const search=node.querySelector('[data-slot="filter-search"] input');
        const selectors=[...node.querySelectorAll('[data-filter-control]')].filter(e=>e.getClientRects().length);
        const expected={'/leads':2,'/customers':3,'/contacts':2,'/products':2,'/activities':2,'/contracts':1,'/pipeline':0,'/service-desk':2,'/automations':0}[route];
        if(!search||selectors.length!==expected)return false;
        const elements=[search,...selectors];
        const root=document.documentElement;
        const frame=node.getBoundingClientRect();
        const boxes=elements.map(e=>e.getBoundingClientRect());
        const contained=boxes.every(b=>b.width>0&&b.left>=frame.left-1&&b.right<=frame.right+1&&b.top>=frame.top-1&&b.bottom<=frame.bottom+1);
        const equalHeight=boxes.every(b=>Math.abs(b.height-boxes[0].height)<1);
        const readable=elements.every(e=>Boolean(e.getAttribute('aria-label'))&&getComputedStyle(e).fontSize===getComputedStyle(search).fontSize);
        const overlap=boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
        const token='--ds-filter-control-height';
        const previous=root.style.getPropertyValue(token);
        const priority=root.style.getPropertyPriority(token);
        let propagated=false;
        try {
            root.style.setProperty(token,'3.125rem');
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            const next=elements.map(e=>e.getBoundingClientRect().height);
            propagated=next.every((h,i)=>Math.abs(h-boxes[i].height)>1&&Math.abs(h-next[0])<1);
        } finally {
            if(previous)root.style.setProperty(token,previous,priority);else root.style.removeProperty(token);
        }
        return contained&&equalHeight&&readable&&!overlap&&propagated;
    },route);
    if(!result)throw new Error('CRM_SHARED_FILTER_COMPOSITION_FAILED');
}

/** Check the actual native form shell and footer before and after scrolling fields. */
async function assertFormDialogComposition(dialog) {
    return dialog.evaluate(node => {
        const header = node.querySelector('[data-slot="dialog-header"]');
        const form = node.querySelector('form[data-slot="form-dialog-form"]');
        const fields = form?.querySelector('[data-slot="form-dialog-fields"]');
        const footer = form?.querySelector('[data-slot="dialog-footer"]');
        const close = node.querySelector('[data-slot="dialog-close"]');
        if (!node.classList.contains('ds-form-dialog-content') || !header || !form || !fields || !footer) return false;
        const footerClose = node.dataset.formClose === 'false';
        if (footerClose ? (!!close || !footer.querySelector('button[type="button"]')) : !close) return false;
        if (fields.contains(footer) || footer.parentElement !== form || fields.parentElement !== form) return false;
        const rect = node.getBoundingClientRect();
        const head = header.getBoundingClientRect();
        const closeRect = close?.getBoundingClientRect();
        const fieldRect = fields.getBoundingClientRect();
        const foot = footer.getBoundingClientRect();
        const within = b => b.left >= rect.left - 1 && b.right <= rect.right + 1 && b.top >= rect.top - 1 && b.bottom <= rect.bottom + 1;
        const titleGroup = header.querySelector('.ds-form-dialog-title-group');
        const action = header.querySelector('.ds-form-dialog-header-action');
        const intersects = (a,b) => Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;
        const headerOverlap = !!closeRect && [titleGroup, action].filter(Boolean).some(e => intersects(e.getBoundingClientRect(),closeRect));
        // Adjacent wrapped descriptions and auxiliary actions must not compete
        // for the same row, including the intermediate tablet breakpoint.
        const description = titleGroup?.querySelector('[data-slot="dialog-description"]');
        const headerRowsSeparated = !!description && !!titleGroup &&
            (!action || (action.getBoundingClientRect().top >= titleGroup.getBoundingClientRect().bottom +
                Math.max(1, parseFloat(getComputedStyle(header).rowGap) || 0) - 1 &&
                !intersects(description.getBoundingClientRect(), action.getBoundingClientRect())));
        const previous = fields.scrollTop;
        fields.scrollTop = fields.scrollHeight;
        const after = footer.getBoundingClientRect();
        fields.scrollTop = previous;
        return getComputedStyle(node).display === 'flex' && getComputedStyle(form).display === 'flex' &&
            getComputedStyle(fields).overflowY === 'auto' &&
            within(head) && (!closeRect || within(closeRect)) && within(fieldRect) && within(foot) &&
            rect.top >= -1 && rect.bottom <= innerHeight + 1 && fieldRect.height > 0 &&
            head.bottom <= fieldRect.top + 1 && fieldRect.bottom <= foot.top + 1 &&
            Math.abs(foot.top - after.top) < 1 && Math.abs(foot.bottom - after.bottom) < 1 &&
            !headerOverlap && headerRowsSeparated && fields.scrollWidth <= fields.clientWidth + 1 &&
            Array.from(footer.querySelectorAll('button')).every(b => within(b.getBoundingClientRect()) && b.getBoundingClientRect().height > 0);
    });
}

/** Administrative read-only tab and modal states. Never save credentials,
 * alter permissions, trigger a provider, or submit a webhook. */
async function assertAdministrativeComposition(page,route,source,capture,artifactDir,prefix) {
    const auditState=async slug=>{
        const audit=await runAxe(page,source);
        if(capture)await page.screenshot({path:resolve(artifactDir,prefix+'-'+slug+'.png'),fullPage:true});
        if(audit.violationsCount+audit.incompleteCount){
            process.stderr.write('CRM_ADMIN_COMPOSITION_AXE='+JSON.stringify({route,state:slug,violations:audit.violations,incomplete:audit.incomplete})+'\n');
            throw new Error('CRM_ADMIN_COMPOSITION_AXE_FAILED');
        }
    };
    if(route==='/settings'){
        await page.getByRole('tab',{name:'Segurança',exact:true}).click();
        await page.getByRole('heading',{name:'Segurança da conta',exact:true}).waitFor({state:'visible'});
        const security=page.getByRole('tabpanel');
        const truthful=await security.evaluate(node=>node.querySelectorAll('input[type="password"],input[type="checkbox"],button').length===0&&
            node.textContent.includes('Esta tela não confirma o estado de segurança')&&
            !node.textContent.includes('2FA está ativado')&&!node.textContent.includes('Windows PC - Chrome'));
        if(!truthful)throw Error('CRM_SECURITY_SIMULATED_STATE');
        await auditState('security');
        await page.getByRole('tab',{name:'Geral',exact:true}).click();
        await page.getByRole('heading',{name:'Dados da Instituição',exact:true}).waitFor({state:'visible'});
    }else if(route==='/integrations'){
        await page.getByRole('tab',{name:'API e Webhooks',exact:true}).click();
        await page.getByRole('heading',{name:'Webhooks',exact:true}).waitFor({state:'visible'});
        await assertWorkspaceComposition(page,route);
        await auditState('api-webhooks');
        const opener=page.getByRole('button',{name:'Novo rascunho',exact:true});
        await opener.focus();
        await page.keyboard.press('Enter');
        const dialog=page.getByRole('dialog',{name:'Novo rascunho de webhook'});
        await dialog.waitFor({state:'visible',timeout:8000});
        await page.waitForTimeout(450);
        if(!await assertFormDialogComposition(dialog))throw Error('CRM_WEBHOOK_SHARED_FORM_COMPOSITION');
        const actualState=await dialog.evaluate(node=>{
            const shell=document.querySelector('[data-slot="crm-dashboard-shell"]');
            const input=node.querySelector('input[type="url"]');
            const help=document.getElementById(input?.getAttribute('aria-describedby')||'');
            const description=node.querySelector('[data-slot="dialog-description"]');
            const range=document.createRange();
            if(!description||!help||!input||!shell?.inert||!node.contains(document.activeElement))return false;
            range.selectNodeContents(description);
            const bounds=description.getBoundingClientRect();
            return help.textContent.includes('sem credenciais')&&node.contains(help)&&
                description.textContent==='Sem envio externo.'&&[...range.getClientRects()].every(r=>r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.top>=bounds.top-1&&r.bottom<=bounds.bottom+1);
        });
        if(!actualState)throw Error('CRM_WEBHOOK_FOCUS_AND_GUIDANCE');
        await auditState('webhook-draft');
        // Exercise the existing focus trap and actual return-to-opener check
        // through the Cancel action, without submitting or contacting a URL.
        await assertOpportunityDialogKeyboard(page,opener,()=>dialog.getByRole('button',{name:'Cancelar',exact:true}).click());
        await page.getByRole('tab',{name:'Integrações',exact:true}).click();
        await page.getByRole('heading',{name:'Microsoft 365',exact:true}).waitFor({state:'visible'});
    }
}

/** Computed composition contract across real rendered workspaces, not just the
 * existence of imports. Keep route/profile/theme matrix and axe checks intact. */
async function assertWorkspaceComposition(page, route) {
    const result=await page.evaluate(route=>{
        const visible=node=>node.getClientRects().length>0;
        const bands=Array.from(document.querySelectorAll('[data-qa-region="stats"][data-presentation="band"]')).filter(visible);
        const grids=Array.from(document.querySelectorAll('[data-slot="workspace-grid"]')).filter(visible);
        const panels=Array.from(document.querySelectorAll('[data-slot="workspace-panel"]')).filter(visible);
        const requiresBand=['/dashboard','/pipeline','/reports','/sales','/leads','/customers','/contacts','/products','/automations'].includes(route);
        const requiresGrid=['/dashboard','/reports','/sales','/integrations','/automations'].includes(route);
        const root=getComputedStyle(document.documentElement);
        const tokenPx=name=>{
            const raw=root.getPropertyValue(name).trim();
            if(raw.endsWith('rem'))return parseFloat(raw)*parseFloat(root.fontSize);
            if(raw.endsWith('px'))return parseFloat(raw);
            return NaN;
        };
        const near=(actual,expected)=>Number.isFinite(expected)&&Math.abs(parseFloat(actual)-expected)<1;
        return {
            bandPresent:!requiresBand||bands.length>0,
            gridPresent:!requiresGrid||grids.length>0,
            framePresent:!(requiresBand||['/settings','/integrations'].includes(route))||!!document.querySelector('[data-workspace-frame]'),
            summaries:bands.every(band=>{
                const css=getComputedStyle(band);
                const tiles=Array.from(band.querySelectorAll('[data-slot="stats-tile"]'));
                return css.display==='grid'&&near(css.columnGap,tokenPx('--ds-summary-separator'))&&
                    band.scrollWidth<=band.clientWidth+1&&tiles.length>0&&tiles.every(tile=>{
                        const style=getComputedStyle(tile);
                        return parseFloat(style.borderTopWidth)===0&&parseFloat(style.borderTopLeftRadius)===0&&tile.scrollWidth<=tile.clientWidth+1;
                    });
            }),
            grids:grids.every(grid=>getComputedStyle(grid).alignItems==='start'&&near(getComputedStyle(grid).gap,tokenPx('--ds-workspace-grid-gap'))&&grid.scrollWidth<=grid.clientWidth+1),
            catalogGeometry:route!=='/automations'||(()=>{
                const catalog=document.querySelector('[data-qa-region="automation-recipes"] [data-slot="workspace-grid"][data-workspace-layout="catalog"]');
                if(!catalog||!visible(catalog))return false;
                const cards=[...catalog.querySelectorAll(':scope > button')];
                const columns=innerWidth>=1280?4:innerWidth>=640?2:1;
                const rows=Math.ceil(cards.length/columns);
                const bounds=catalog.getBoundingClientRect();
                const tops=new Set(cards.map(card=>Math.round(card.getBoundingClientRect().top)));
                return cards.length===6&&getComputedStyle(catalog).gridTemplateColumns.split(' ').length===columns&&tops.size===rows&&cards.every(card=>{
                    const rect=card.getBoundingClientRect();
                    return rect.width>0&&rect.height>0&&rect.left>=bounds.left-1&&rect.right<=bounds.right+1&&card.scrollWidth<=card.clientWidth+1&&
                        !!card.getAttribute('aria-label')&&(card.disabled||card.tabIndex>=0);
                });
            })(),
            panelGeometry:panels.every(panel=>{
                const css=getComputedStyle(panel);
                return near(css.paddingInlineStart,tokenPx('--ds-workspace-panel-padding'))&&near(css.paddingInlineEnd,tokenPx('--ds-workspace-panel-padding'))&&panel.scrollWidth<=panel.clientWidth+1;
            }),
            panelsPresent:!requiresGrid||panels.length>0,
            headers:Array.from(document.querySelectorAll('[data-slot="workspace-panel-header"]')).filter(visible).every(header=>{
                const title=header.querySelector('h2,h3');
                return !!title&&near(getComputedStyle(title).fontSize,tokenPx('--ds-type-section-title-size'))&&Number(getComputedStyle(title).fontWeight)===600;
            }),
        };
    },route);
    if(Object.values(result).some(value=>!value))throw new Error('CRM_WORKSPACE_COMPOSITION '+JSON.stringify(result));
}

async function assertDashboardDragHandles(page, viewportName) {
    const toggle=page.locator('[data-slot="dashboard-layout-toggle"]');
    if(await toggle.getAttribute('aria-label')!=='Personalizar dashboard')throw Error('CRM_DASHBOARD_CUSTOMIZE_LABEL');
    if(await page.locator('[data-rfd-drag-handle-draggable-id]').count()!==0||await toggle.getAttribute('aria-expanded')!=='false')throw Error('CRM_DASHBOARD_DEFAULT_MODE');
    await toggle.click();
    const config=page.getByRole('region',{name:'Personalizar dashboard',exact:true});
    await config.waitFor({state:'visible'});
    try {
    if(await toggle.getAttribute('aria-label')!=='Concluir personalização do dashboard')throw Error('CRM_DASHBOARD_CUSTOMIZE_EDIT_LABEL');
    const state = await page.evaluate((isMobile) => {
        const handles = Array.from(document.querySelectorAll('[data-rfd-drag-handle-draggable-id]'));
        const counts = { handles: handles.length, invalidDescription: 0, unlabeled: 0, notKeyboardReachable: 0, invisibleMobile: 0, emptyWidget: 0, overlappingMobile: 0 };
        const handleRects = [];
        for (const handle of handles) {
            const refs = (handle.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
            if (!refs.length || refs.some((id) => !document.getElementById(id))) counts.invalidDescription++;
            if (!handle.getAttribute('aria-label') && !handle.getAttribute('aria-labelledby')) counts.unlabeled++;
            if (handle.tabIndex < 0 || handle.getAttribute('role') !== 'button') counts.notKeyboardReachable++;
            if (isMobile && Number(getComputedStyle(handle).opacity) < 0.99) counts.invisibleMobile++;
            const content = handle.closest('[data-qa-region]')?.querySelector('[data-slot="dashboard-widget-content"]');
            if (!content || content.getBoundingClientRect().height < 1) counts.emptyWidget++;
            if (isMobile) {
                const rect = handle.getBoundingClientRect();
                if (handleRects.some(other => rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top)) counts.overlappingMobile++;
                handleRects.push(rect);
            }
        }
        return counts;
    }, viewportName === 'mobile' || viewportName === 'tablet');
    if (state.handles !== 9 || state.invalidDescription || state.unlabeled ||
        state.notKeyboardReachable || state.invisibleMobile || state.emptyWidget || state.overlappingMobile) {
        throw new Error('CRM_B4_DASHBOARD_DRAG_ARIA_FAILED:' + JSON.stringify(state));
    }
    const first=page.getByRole('button',{name:'Mover widget Estatísticas Principais',exact:true});
    await first.focus();
    if(!await first.evaluate(node=>document.activeElement===node))throw Error('CRM_DASHBOARD_DRAG_FOCUS');
    // Configuration is local UI state, never a write to business records.
    const checkbox=config.getByRole('checkbox',{name:'Desempenho por responsável',exact:true});
    await checkbox.uncheck();
    await page.locator('.ds-dashboard-grid > [data-qa-region="performers"]').waitFor({state:'hidden'});
    if(await page.locator('[data-rfd-drag-handle-draggable-id]').count()!==8)throw Error('CRM_DASHBOARD_HIDDEN_HANDLE');
    await config.getByRole('button',{name:'Restaurar Padrão',exact:true}).click();
    await page.locator('.ds-dashboard-grid > [data-qa-region="performers"]').waitFor({state:'visible'});
    if(await page.locator('[data-rfd-drag-handle-draggable-id]').count()!==9)throw Error('CRM_DASHBOARD_RESTORED_HANDLES');
    } finally {
        await toggle.click();
        await config.waitFor({state:'hidden'});
    }
    if(await page.locator('[data-rfd-drag-handle-draggable-id]').count()!==0||await toggle.getAttribute('aria-expanded')!=='false')throw Error('CRM_DASHBOARD_RESTORED_VIEW');
}

async function assertLayout(page) {
    const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        main: Boolean(document.querySelector('main')),
        navigation: Boolean(document.querySelector('nav[aria-label="Áreas principais"]')) &&
            Boolean(document.querySelector('nav[aria-label^="Navegação de "]')),
    }));
    if (!layout.main || !layout.navigation) throw new Error('Dashboard shell is incomplete.');
    if (layout.scrollWidth > layout.viewportWidth) throw new Error(`Document overflows viewport (${layout.scrollWidth}px > ${layout.viewportWidth}px).`);
}

/**
 * Verify real shared components across multiple authenticated route families.
 * The browser changes exactly ONE primitive at a time, measures the computed
 * style and restores the inline override. No settings are persisted and no
 * tenant data is modified. This is a propagation test, not a screenshot-only claim.
 */
async function assertDesignTokenPropagation(page) {
    return page.evaluate(async () => {
        const root = document.documentElement;
        const title = document.querySelector('[data-slot="crm-page-header"] h1');
        const summary = document.querySelector('[data-qa-region="stats"]');
        const tile = summary?.querySelector('[data-slot="stats-tile"]');
        const band = summary?.dataset.presentation === 'band';
        const primary = document.querySelector('[data-slot="button"][data-variant="default"]');
        if (!title || !tile || !primary || !band) {
            throw new Error('Design-token propagation lacks real header, stat tile or primary button.');
        }
        const gradient = document.createElement('div');
        gradient.className = 'ds-gradient-context';
        gradient.setAttribute('aria-hidden', 'true');
        gradient.style.cssText = 'position:fixed;left:-9999px;pointer-events:none;width:32px;height:32px;';
        document.body.append(gradient);
        const legacy = document.createElement('div');
        legacy.className = 'text-sm rounded-xl shadow-md font-black tracking-widest';
        legacy.setAttribute('aria-hidden', 'true');
        legacy.style.cssText = 'position:fixed;left:-9999px;pointer-events:none;width:32px;height:32px;';
        document.body.append(legacy);
        const specs = [
            ['primary', '--ds-base-primary', 'oklch(0.37 0.1 230)', primary, 'backgroundColor'],
            ['title-size', '--ds-type-page-title-size', '2.125rem', title, 'fontSize'],
            ['panel-radius', '--ds-base-radius-panel', '1.625rem', summary, 'borderTopLeftRadius'],
            // Segmented summaries intentionally have no individual card shadows.
            // A token change must not turn the flat cells into separate cards.
            ['card-shadow', '--ds-shadow-card', '0 0 0 6px rgba(13, 33, 56, 0.32)', tile, 'boxShadow', 'flat'],
            ['body-font', '--ds-font-family-body', 'Georgia, serif', document.body, 'fontFamily'],
            ['highlight-gradient', '--ds-highlight-start', 'oklch(0.72 0.06 210)', gradient, 'backgroundImage'],
            ['legacy-text-size', '--ds-type-body-size', '1.125rem', legacy, 'fontSize'],
            ['legacy-radius', '--ds-base-radius-panel', '1.75rem', legacy, 'borderTopLeftRadius'],
            ['legacy-shadow', '--ds-shadow-card', '0 0 0 3px rgba(23, 43, 61, 0.4)', legacy, 'boxShadow'],
            ['legacy-weight', '--ds-type-heavy-weight', '650', legacy, 'fontWeight'],
            ['legacy-letter-spacing', '--ds-tracking-widest', '0.2em', legacy, 'letterSpacing'],
        ];
        const completed = [];
        try {
            for (const [name, token, value, node, property, mode = 'change'] of specs) {
                const element = node;
                const previous = root.style.getPropertyValue(token);
                const priority = root.style.getPropertyPriority(token);
                const transition = element.style.transition;
                const before = getComputedStyle(element)[property];
                element.style.transition = 'none';
                try {
                    root.style.setProperty(token, value);
                    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                    const after = getComputedStyle(element)[property];
                    const valid = mode === 'flat' ? before === 'none' && after === 'none' : Boolean(before && after && before !== after);
                    if (!valid) throw new Error('CRM_DESIGN_TOKEN_' + name.toUpperCase().replaceAll('-', '_'));
                    completed.push(name);
                } finally {
                    if (previous) root.style.setProperty(token, previous, priority);
                    else root.style.removeProperty(token);
                    element.style.transition = transition;
                }
            }
        } finally {
            gradient.remove();
            legacy.remove();
        }
        return completed;
    });
}


/** Final cross-route audit: use the actual rendered shell, headers, controls and
 * summaries, never a fabricated page. Mutations are temporary CSS-only probes. */
// Playwright prefixes exceptions thrown by page.evaluate. Keep known assertion
// identifiers without recording exception messages or user/fixture text.
function safeRouteAssertionCode(error) {
    const message = error instanceof Error ? error.message : '';
    return message.match(/^(?:page\.evaluate: (?:Error: )?)?(CRM_[A-Z0-9_]+|AUTOMATION_[A-Z0-9_]+|COMMERCIAL_[A-Z0-9_]+|LOCAL_QA_FIXTURE_NOT_RENDERED)\b/)?.[1] ??
        (error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'ASSERTION_OR_RUNTIME_ERROR');
}

async function assertRenderedTypography(page) {
    const result = await page.evaluate(() => {
        const roles = ['page-title','section-title','record','metadata','metadata-emphasis','control','label','table','table-heading','body','metric','emphasis','badge'];
        const selectors = roles.flatMap(role => ['main .ds-type-' + role, '[role="dialog"] .ds-type-' + role]);
        const candidates = [...document.querySelectorAll([...selectors, 'main .ds-case-default'].join(','))];
        const visible = candidates.filter(el => el.getClientRects().length && (el.textContent?.trim() || el.matches('input:not([type=hidden]), textarea, select')) && getComputedStyle(el).visibility !== 'hidden' && !el.closest('.ds-print-document, .ds-type-code'));
        const failures = [];
        let exactProbes = 0;
        for (const el of visible) {
            const style = getComputedStyle(el);
            const assigned = roles.filter(role => el.classList.contains('ds-type-' + role));
            if (assigned.length > 1) failures.push({ role: 'multiple-semantic-roles', count: assigned.length });
            if (assigned.length === 1) {
                const role = assigned[0];
                const token = role === 'table-heading' ? 'label' : role;
                const prefix = '--ds-type-' + token;
                const expectedSize = parseFloat(style.getPropertyValue(prefix + '-size'));
                const expectedWeight = parseFloat(style.getPropertyValue(prefix + '-weight'));
                const expectedLeading = parseFloat(style.getPropertyValue(prefix + '-leading'));
                const size = parseFloat(style.fontSize);
                const line = parseFloat(style.lineHeight);
                if (![expectedSize,expectedWeight,expectedLeading,size,line].every(Number.isFinite) ||
                    Math.abs(size-expectedSize)>0.05 || Number(style.fontWeight)!==expectedWeight ||
                    Math.abs(line-expectedSize*expectedLeading)>0.2) {
                    failures.push({ role, size: style.fontSize, weight: style.fontWeight, line: style.lineHeight, expectedSize, expectedWeight, expectedLeading });
                }
                exactProbes++;
            }
            if (Number(style.fontWeight) > 600 || style.textTransform === 'uppercase' || Math.abs(parseFloat(style.letterSpacing) || 0) > 0.01) {
                failures.push({ tag: el.tagName, weight: style.fontWeight, casing: style.textTransform, spacing: style.letterSpacing });
            }
        }
        const titles = [...document.querySelectorAll('[data-slot="dashboard-widget-title"]')].filter(el => el.getClientRects().length);
        for (const title of titles) {
            const style = getComputedStyle(title);
            const expectedSize = getComputedStyle(document.documentElement).getPropertyValue('--ds-type-section-title-size').trim();
            if (style.fontSize !== expectedSize || Number(style.fontWeight) !== 600) failures.push({ role: 'dashboard-widget-title', size: style.fontSize, weight: style.fontWeight });
        }
        if (location.pathname === '/dashboard') {
            for (const region of ['ai_actions','chart','tasks','recent_deals','performers','funnel','health']) {
                const widget = document.querySelector('[data-qa-region="' + region + '"]');
                if (widget && widget.getClientRects().length && widget.querySelectorAll('[data-slot="dashboard-widget-title"]').length !== 1) {
                    throw new Error('CRM_DASHBOARD_TYPOGRAPHY_MISSING ' + region);
                }
            }
        }
        if (!visible.length) throw new Error('CRM_OPERATIONAL_TYPOGRAPHY_PROBES_MISSING');
        return { visible: visible.length, exactProbes, dashboardTitles: titles.length, failures: failures.slice(0, 12) };
    });
    const { failures, ...receipt } = result;
    if (failures.length) {
        // The in-page probe supplies only role names, tag names and computed CSS
        // tuples. Do not capture content, HTML, form values or selectors.
        const error = new Error('CRM_OPERATIONAL_TYPOGRAPHY');
        error.typographyDiagnostics = failures;
        throw error;
    }
    return receipt;
}

async function assertWorkspaceTokenCoverage(page) {
    return page.evaluate(async () => {
        const root = document.documentElement;
        const header = document.querySelector('main > header');
        const nav = document.querySelector('#crm-sidebar nav[aria-label="Áreas principais"] a');
        const button = header?.querySelector('[data-slot="button"][data-size="icon"]');
        const headerGroup = header?.firstElementChild;
        if (!header || !nav || !button || !headerGroup) {
            throw new Error('CRM_FINAL_TOKEN_SHELL_MISSING');
        }
        const specs = [
            ['background', '--ds-base-background', 'oklch(0.71 0.08 220)', header, 'backgroundColor'],
            ['body-font', '--ds-font-family-body', 'Georgia, serif', document.body, 'fontFamily'],
            ['control-radius', '--ds-base-radius-control', '1.875rem', nav, 'borderTopLeftRadius'],
            ['navigation-target', '--ds-nav-target-size', '3.25rem', nav, 'width'],
            ['control-height', '--ds-control-height-default', '3.125rem', button, 'height'],
            ['spacing-scale', '--ds-spacing-unit', '0.375rem', headerGroup, 'columnGap'],
        ];
        const title = document.querySelector('[data-slot="crm-page-header"] h1');
        const pageHeader = document.querySelector('[data-slot="crm-page-header"]');
        const summary = document.querySelector('[data-qa-region="stats"]');
        if (title) specs.push(['page-title', '--ds-type-page-title-size', '2.125rem', title, 'fontSize']);
        if (pageHeader) specs.push(['page-header-gap', '--ds-page-header-gap', '1.375rem', pageHeader, 'rowGap']);
        if (summary) {
            const directory = summary.dataset.density === 'directory';
            if (summary.dataset.presentation !== 'band') throw new Error('CRM_FINAL_SHARED_SUMMARY_MISSING');
            specs.push(['summary-gap', '--ds-summary-separator', '1.375rem', summary, 'rowGap']);
            specs.push(['summary-column-gap', '--ds-summary-separator', '1.375rem', summary, 'columnGap']);
            if (directory) {
                const tile = summary.querySelector('[data-slot="stats-tile"]');
                const input = document.querySelector('[data-slot="crm-filter-bar"][data-density="directory"] input');
                if (!tile || !input) throw new Error('CRM_FINAL_DIRECTORY_COMPONENTS_MISSING');
                specs.push(['directory-summary-padding', '--ds-stat-compact-padding', '1.25rem', tile, 'paddingTop']);
                specs.push(['directory-summary-radius', '--ds-base-radius-panel', '1.625rem', summary, 'borderTopLeftRadius']);
                specs.push(['directory-filter-height', '--ds-control-height-large', '3.25rem', input, 'height']);
                if (['/leads','/contacts','/customers','/products'].includes(location.pathname)) {
                    const heading = document.querySelector('.ds-directory-data th');
                    if (!heading) throw new Error('CRM_FINAL_DIRECTORY_TABLE_MISSING');
                    specs.push(['directory-table-padding', '--ds-table-cell-inline', '1.625rem', heading, 'paddingLeft']);
                }
            }
        }
        const completed = [];
        for (const [name, token, value, element, property] of specs) {
            const previous = root.style.getPropertyValue(token);
            const priority = root.style.getPropertyPriority(token);
            const transition = element.style.transition;
            const before = getComputedStyle(element)[property];
            element.style.transition = 'none';
            try {
                root.style.setProperty(token, value);
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                const after = getComputedStyle(element)[property];
                if (!before || !after || before === after) throw new Error('CRM_FINAL_TOKEN_NOT_PROPAGATED_' + name.toUpperCase().replaceAll('-', '_'));
                completed.push(name);
            } finally {
                if (previous) root.style.setProperty(token, previous, priority);
                else root.style.removeProperty(token);
                element.style.transition = transition;
            }
        }
        return completed;
    });
}

async function assertMobileMenuKeyboard(page, source, capture, artifactDir, screenshotName) {
    const opener = page.getByRole('button', { name: 'Abrir menu' });
    const sidebar = page.locator('#crm-sidebar');
    await opener.focus();
    const leaked = await sidebar.locator('a').first().evaluate(node => {
        node.focus();
        return document.activeElement === node;
    });
    if (leaked) throw new Error('CRM_FINAL_MENU_CLOSED_FOCUS_LEAK');
    await opener.click();
    await page.getByRole('dialog', { name: 'Menu de navegação' }).waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.getElementById('crm-sidebar')?.contains(document.activeElement));
    if (!(await page.locator('main').evaluate(node => node.inert))) throw new Error('CRM_FINAL_MENU_BACKGROUND_NOT_INERT');
    // Inert alone does not stop the Dashboard's z-50 drag handles painting
    // over the equally ranked drawer. Assert the real workspace stacking
    // context as well as keyboard isolation, on mobile and tablet.
    const stacking = await page.evaluate(() => {
        const workspace = document.querySelector('main');
        const drawer = document.getElementById('crm-sidebar');
        if (!workspace || !drawer || workspace.parentElement !== drawer.parentElement) return false;
        const workspaceStyle = getComputedStyle(workspace);
        const drawerStyle = getComputedStyle(drawer);
        const workspaceZ = workspaceStyle.zIndex === 'auto' ? 0 : Number(workspaceStyle.zIndex);
        return workspaceStyle.isolation === 'isolate' &&
            drawerStyle.position === 'fixed' && Number(drawerStyle.zIndex) > workspaceZ;
    });
    if (!stacking) throw new Error('CRM_FINAL_MENU_VISUAL_STACKING_LEAK');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    if (!(await sidebar.evaluate(node => node.contains(document.activeElement)))) throw new Error('CRM_FINAL_MENU_FOCUS_ESCAPE');
    await page.waitForTimeout(250);
    if (capture) await page.screenshot({ path: resolve(artifactDir, screenshotName), fullPage: true });
    const audit = await runAxe(page, source);
    await page.keyboard.press('Escape');
    await sidebar.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-slot') === 'crm-mobile-menu-trigger');
    if (await page.locator('main').evaluate(node => node.inert)) throw new Error('CRM_FINAL_MENU_BACKGROUND_STILL_INERT');
    if (await page.locator('main').evaluate(node => getComputedStyle(node).isolation === 'isolate')) {
        throw new Error('CRM_FINAL_MENU_STACKING_NOT_RESTORED');
    }
    if (audit.violationsCount + audit.incompleteCount) throw new Error('CRM_FINAL_MENU_AXE_FINDINGS');
}

async function assertMobileNavigation(page, baseUrl) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(routeUrl(baseUrl, '/dashboard'), { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    const sidebar = page.locator('aside');
    await sidebar.waitFor({ state: 'visible' });
    const openTranslate = await sidebar.evaluate((element) => getComputedStyle(element).translate);
    if (openTranslate !== '0px') throw new Error('Mobile menu did not open.');
    await page.getByRole('link', { name: 'Comercial' }).click();
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await sidebar.waitFor({ state: 'visible' });
    await page.getByRole('link', { name: 'Pipeline' }).click();
    await page.waitForURL((url) => url.pathname === '/pipeline', { timeout: 20_000 });
    const closedTranslate = await sidebar.evaluate((element) => getComputedStyle(element).translate);
    if (closedTranslate !== '-100%') throw new Error('Mobile menu did not close after navigation.');
}

async function runAxe(page, source) {
    // Inject axe once per authenticated page. Repeated script injection in the
    // same dynamically changing Radix dialog can invalidate internal virtual
    // trees; axe.reset() resets cached evaluation state without disabling rules.
    const loaded = await page.evaluate(() => Boolean(window.axe?.run && window.axe?.reset));
    if (!loaded) await page.addScriptTag({ content: source });
    const report = await page.evaluate(async () => {
        window.axe.reset();
        const result = await window.axe.run(document, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
        });
        // Record only rule identifiers, node counts and limited computed CSS.
        // Never retain HTML, text, attributes, selectors, URLs or screenshots.
        const safeColor = (value) => {
            if (typeof value !== 'string' || value.length > 180) return 'unresolved';
            const clean = value.trim().toLowerCase();
            if (clean === 'transparent' || clean === 'currentcolor') return clean;
            if (/^#[a-f0-9]{3,8}$/.test(clean)) return clean;
            const format = /^(rgba?|hsla?|oklch|oklab|lab|lch|color)\(/.exec(clean)?.[1];
            if (!format) return 'unresolved';
            // Return numeric channels only; never raw strings, selectors or user data.
            const channels = (clean.match(/-?\d+(?:\.\d+)?%?/g) || []).slice(0, 6);
            return channels.length ? format + '(' + channels.join(',') + ')' : 'unresolved';
        };
        const safeCheck = (check) => {
            const id = /^[a-z][a-z0-9-]{0,70}$/.test(check.id || '') ? check.id : 'unknown-check';
            const message = typeof check.message === 'string' ? check.message.toLowerCase() : '';
            const reason = /background gradient/.test(message) ? 'gradient' :
                /background image/.test(message) ? 'background-image' :
                /overlap|obscur/.test(message) ? 'overlap' :
                /outside.*viewport/.test(message) ? 'outside-viewport' :
                /pseudo.element|pseudo element/.test(message) ? 'pseudo-element' :
                /parse.*color|color.*pars/.test(message) ? 'color-parse' :
                /transparen|alpha/.test(message) ? 'alpha' :
                /text.shadow/.test(message) ? 'text-shadow' :
                /1:1 contrast|equal.*ratio/.test(message) ? 'equal-ratio' :
                /short.*text/.test(message) ? 'short-text' :
                'undetermined';
            // axe-core's incomplete result has a structured messageKey.
            // Report only allowlisted categories and ARIA ATTRIBUTE NAMES,
            // never attribute values (which may contain a customer's title).
            const data = check.data;
            const messageKey = data && typeof data === 'object' &&
                typeof data.messageKey === 'string' &&
                ['noId', 'noIdShadow', 'ariaCurrent', 'idrefs', 'empty', 'controlsWithinPopup'].includes(data.messageKey)
                ? data.messageKey : 'unclassified';
            const needsReview = data && typeof data === 'object' && typeof data.needsReview === 'string'
                ? data.needsReview : '';
            const attributeName = /^aria-[a-z-]+/.exec(needsReview)?.[0] || 'unclassified';
            const safeAttributeName = [
                'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-controls',
                'aria-owns', 'aria-current', 'aria-hidden', 'aria-errormessage',
            ].includes(attributeName) ? attributeName : 'other-aria-attribute';
            return { id, reason, messageKey, attributeName: safeAttributeName,
                dataKind: Array.isArray(data) ? 'array' : data === null ? 'null' : typeof data };
        };
        const staticTags = new Set([
            'html', 'body', 'main', 'header', 'nav', 'aside', 'section', 'article',
            'div', 'span', 'p', 'button', 'a', 'input', 'select', 'textarea',
            'label', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'h1', 'h2', 'h3',
        ]);
        const inspect = (node) => {
            let element = null;
            try {
                const selector = Array.isArray(node.target) ? node.target[0] : null;
                if (typeof selector === 'string') element = document.querySelector(selector);
            } catch {
                // Complex shadow DOM targets are intentionally not serialized.
            }
            if (!element) return { resolved: false };
            const regions = new Set(['stats', 'dashboard-stats-widget', 'chart', 'funnel', 'recent_deals', 'tasks', 'health', 'performers', 'ai_suggestions', 'ai_actions', 'deal-doctor', 'deal-risk', 'deal-actions', 'deal-dialog', 'deal-header', 'deal-tabs', 'deal-sidebar', 'deal-financial', 'goals-commissions']);
            const candidateRegion = element.closest('[data-qa-region]')?.getAttribute('data-qa-region');
            const region = regions.has(candidateRegion) ? candidateRegion : 'outside-widgets';
            // Persist only structural and numeric data. Never store HTML,
            // text, selectors, identifiers, customer data or URLs in reports.
            const box = element.getBoundingClientRect();
            const inViewport = box.width > 0 && box.height > 0 &&
                box.left < innerWidth && box.top < innerHeight &&
                box.right > 0 && box.bottom > 0;
            const centerX = inViewport ? Math.max(0, Math.min(innerWidth - 1, box.left + box.width / 2)) : -1;
            const centerY = inViewport ? Math.max(0, Math.min(innerHeight - 1, box.top + box.height / 2)) : -1;
            const hit = inViewport ? document.elementFromPoint(centerX, centerY) : null;
            const hitTest = !hit ? 'none' : hit === element || element.contains(hit) ? 'clear' :
                hit.contains(element) ? 'ancestor' : 'other';
            const pseudoPresent = (selector) => {
                const content = getComputedStyle(element, selector).content;
                return content !== 'none' && content !== 'normal' && content !== '';
            };
            const geometry = {
                inDialog: Boolean(element.closest('[role="dialog"]')),
                radixFocusGuard: element.hasAttribute('data-radix-focus-guard'),
                inAriaHidden: Boolean(element.closest('[aria-hidden="true"]')),
                inInert: Boolean(element.closest('[inert]')),
                tabIndex: Number.isInteger(element.tabIndex) ? element.tabIndex : -1,
                inViewport,
                bounds: inViewport ? [box.x, box.y, box.width, box.height].map(n => Math.round(n / 4) * 4) : [],
                hitTest,
                pseudoBefore: pseudoPresent('::before'),
                pseudoAfter: pseudoPresent('::after'),
            };
            const levels = [];
            let current = element;
            for (let depth = 0; current && depth < 10; depth += 1) {
                const style = getComputedStyle(current);
                const tag = current.tagName?.toLowerCase() || '';
                levels.push({
                    tag: staticTags.has(tag) ? tag : 'other',
                    color: safeColor(style.color),
                    background: safeColor(style.backgroundColor),
                    opacity: /^\d?(?:\.\d+)?$/.test(style.opacity) ? style.opacity : 'unresolved',
                    backgroundImage: style.backgroundImage !== 'none',
                    imageKind: /gradient\(/.test(style.backgroundImage) ? 'gradient' :
                        /url\(/.test(style.backgroundImage) ? 'image' : 'none',
                    backdropFilter: style.backdropFilter !== 'none',
                });
                current = current.parentElement;
            }
            return { resolved: true, region, isSvg: Boolean(element.closest('svg')), geometry, levels };
        };
        const sanitizeRule = (id) => /^[a-z][a-z0-9-]{0,70}$/.test(id || '')
            ? id : 'unknown-rule';
        const inspectViolation = (node) => {
            // Only boolean accessibility properties and allowlisted style categories.
            // Do NOT record text, attribute values, selectors, HTML or user data.
            let element = null;
            try {
                const selector = Array.isArray(node.target) ? node.target[0] : null;
                if (typeof selector === 'string') element = document.querySelector(selector);
            } catch {}
            if (!element) return { resolved: false };
            const style = getComputedStyle(element);
            const tag = element.tagName?.toLowerCase() || '';
            const candidateRegion = element.closest('[data-qa-region]')?.getAttribute('data-qa-region');
            const regions = new Set(['stats', 'dashboard-stats-widget', 'chart', 'funnel', 'recent_deals', 'tasks', 'health', 'performers', 'ai_suggestions', 'ai_actions', 'deal-doctor', 'deal-risk', 'deal-actions', 'deal-dialog', 'deal-header', 'deal-tabs', 'deal-sidebar', 'deal-financial', 'goals-commissions']);
            return {
                resolved: true,
                tag: staticTags.has(tag) ? tag : 'other',
                region: regions.has(candidateRegion) ? candidateRegion : 'outside-widgets',
                hasAriaLabel: element.hasAttribute('aria-label'),
                hasAriaLabelledBy: element.hasAttribute('aria-labelledby'),
                hasExplicitLabel: Boolean(element.labels?.length),
                hasTitle: element.hasAttribute('title'),
                hasVisibleText: Boolean((element.innerText || '').trim()),
                hasSvgIcon: Boolean(element.querySelector('svg')),
                isSvg: Boolean(element.closest('svg')),
                // Quantized bounding box only; no names, content or selectors.
                bounds: (() => {
                    const rect = element.getBoundingClientRect();
                    return [rect.x, rect.y, rect.width, rect.height].map(n => Math.round(n / 4) * 4);
                })(),
                color: safeColor(style.color),
                background: safeColor(style.backgroundColor),
                hasBackgroundImage: style.backgroundImage !== 'none',
            };
        };
        return {
            incomplete: result.incomplete.slice(0, 6).map(({ id, nodes }) => ({
                rule: sanitizeRule(id),
                count: nodes?.length || 0,
                samples: (nodes || []).slice(0, 16).map((node) => ({
                    ...inspect(node),
                    checks: [...(node.any || []), ...(node.all || []), ...(node.none || [])]
                        .slice(0, 3).map(safeCheck),
                })),
            })),
            incompleteCount: result.incomplete.length,
            violations: result.violations.slice(0, 12).map(({ id, nodes }) => ({
                rule: sanitizeRule(id),
                count: nodes?.length || 0,
                samples: (nodes || []).slice(0, 5).map(inspectViolation),
            })),
            violationsCount: result.violations.length,
        };
    });
    return report;
}

// Prove the compact list has both the identity and the action in view. Compare
// every hidden desktop column to its visible labelled mobile equivalent.
async function assertDirectoryRecordLayout(frame, compact) {
    const result = await frame.evaluate((node, compact) => {
        const table = node.querySelector('table');
        const headers = [...table.tHead.rows[0].cells];
        const visible = element => getComputedStyle(element).display !== 'none' && element.getClientRects().length > 0;
        const text = element => element.textContent.replace(/\s+/g, ' ').trim();
        const same = (a,b) => a.length === b.length && a.every((value,i) => value === b[i]);
        const bounds = node.getBoundingClientRect();
        const fits = element => {
            const b = element.getBoundingClientRect();
            return b.width > 0 && b.left >= bounds.left - 1 && b.right <= bounds.right + 1;
        };
        const headerPass = compact ? same(headers.filter(visible), [headers[0], headers.at(-1)]) : headers.every(visible);
        const rowPass = [...table.tBodies[0].rows].every(row => {
            const cells = [...row.cells];
            const details = cells[0].querySelector('[data-slot="directory-mobile-details"]');
            if (!details) return false;
            if (!compact) return !visible(details) && cells.every(visible);
            const labels = [...details.querySelectorAll('dt')];
            const values = [...details.querySelectorAll('dd')];
            const trigger = cells.at(-1).querySelector('[data-slot="row-actions-trigger"]');
            return same(cells.filter(visible), [cells[0], cells.at(-1)]) && visible(details) &&
                same(labels.map(text), headers.slice(1,-1).map(text)) &&
                same(values.map(text), cells.slice(1,-1).map(text)) &&
                fits(cells[0]) && fits(cells.at(-1)) && fits(details) &&
                labels.every(fits) && values.every(fits) && (!trigger || fits(trigger)) &&
                details.scrollWidth <= details.clientWidth + 1;
        });
        return {headerPass,rowPass,compactFits:!compact || (node.scrollWidth <= node.clientWidth + 1 && node.scrollLeft === 0)};
    }, compact);
    if (!Object.values(result).every(Boolean)) {
        process.stderr.write('CRM_DIRECTORY_RESPONSIVE_DIAGNOSTIC='+JSON.stringify({compact,...result})+'\n');
        throw Error('CRM_DIRECTORY_RESPONSIVE_RECORD_LAYOUT');
    }
}

// Audit the whole document, not just the foreground menu. Keep the raw
// sanitized result, including any page-level review request. Then verify
// the actual keyboard interaction and the restored document; never disable
// an axe rule or treat a violation as a successful manual review.
async function auditOpenRowMenu(page, menu, source, capture, artifactDir, screenshotName) {
    await page.waitForTimeout(300);
    const trigger = await menu.evaluateHandle(element => [...document.querySelectorAll('button[data-slot="row-actions-trigger"]')]
        .find(button => element.id && button.getAttribute('aria-controls') === element.id) ?? null);
    try {
        if (!(await trigger.evaluate(node => node instanceof HTMLButtonElement))) throw Error('CRM_ROW_MENU_TRIGGER_MISSING');
        const blocked = await trigger.evaluate(node => {
            const inert = !!node.closest('[inert]');
            node.focus();
            return inert && document.activeElement !== node;
        });
        const interaction = await menu.evaluate(element => {
            const bounds = element.getBoundingClientRect();
            let isolated = true;
            for (let node = element; node && node !== document.body; node = node.parentElement) {
                if (!node.parentElement) break;
                for (const sibling of node.parentElement.children) {
                    if (sibling === node || !(sibling instanceof HTMLElement) || /^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName)) continue;
                    if (!sibling.inert) isolated = false;
                }
            }
            const externalTabStop = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex], [contenteditable]')].some(node =>
                node instanceof HTMLElement && !element.contains(node) && node.tabIndex >= 0 &&
                !node.matches(':disabled') && !node.closest('[inert]') && node.getClientRects().length > 0 &&
                getComputedStyle(node).visibility === 'visible');
            return {
                isolated: isolated && !externalTabStop,
                focus: element.contains(document.activeElement),
                visible: bounds.width > 0 && bounds.height > 0 && bounds.left >= -1 && bounds.top >= -1 && bounds.right <= innerWidth + 1 && bounds.bottom <= innerHeight + 1,
                noRepeatedNavigation: !element.querySelector('nav, header, [role="navigation"], [role="banner"], a[href]') &&
                    !!element.querySelector('[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]'),
            };
        });
        const report = await runAxe(page, source);
        if (capture) await page.screenshot({path:resolve(artifactDir,screenshotName+'.png')});
        await page.keyboard.press('Escape');
        await menu.waitFor({state:'hidden'});
        await page.waitForFunction(button => document.activeElement === button && !button.closest('[inert], [aria-hidden="true"]'), trigger);
        const restored = await trigger.evaluate(button => button.isConnected && document.activeElement === button && !button.closest('[inert], [aria-hidden="true"]'));
        await page.waitForTimeout(300);
        const closedReport = await runAxe(page, source);
        const proof = {...interaction, backgroundBlocked:blocked, restored,
            skipNavigation:skipNavigationProofs.get(page) === new URL(page.url()).pathname};
        const disposition = rowMenuAccessibilityDisposition(report, closedReport, proof);
        process.stdout.write('CRM_ROW_MENU_A11Y_REVIEW='+JSON.stringify({disposition,proof,open:report,closed:closedReport})+'\n');
        if (disposition === 'unresolved') {
            process.stderr.write('CRM_ROW_MENU_DIAGNOSTIC=' + JSON.stringify({interaction, ...report, proof, closedReport}) + '\n');
            throw Error('CRM_ROW_MENU_OPEN_STATE_FAILED');
        }
    } finally { await trigger.dispose(); }
}

// Confirm the actual browser's inert boundary for every audited automation modal.
async function assertAutomationDialogIsolation(page, dialog) {
    const shell = page.locator('[data-slot="crm-dashboard-shell"]');
    if (!(await shell.evaluate(element => element.inert))) {
        throw new Error('AUTOMATION_DIALOG_BACKGROUND_NOT_INERT');
    }
    await dialog.locator('button:not([disabled])').first().focus();
    const backgroundBlocked = await dialog.evaluate(node => {
        const shell = document.querySelector('[data-slot="crm-dashboard-shell"]');
        const target = shell?.querySelector('button:not([disabled]), a[href]');
        if (!(target instanceof HTMLElement)) return false;
        target.focus();
        return node.contains(document.activeElement) &&
            !document.activeElement?.closest('[aria-hidden="true"], [inert]');
    });
    if (!backgroundBlocked) throw new Error('AUTOMATION_BACKGROUND_FOCUS_ACCEPTED');
    for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        if (!(await dialog.evaluate(node => node.contains(document.activeElement) &&
            !document.activeElement?.closest('[aria-hidden="true"], [inert]')))) {
            throw new Error('AUTOMATION_DIALOG_FOCUS_LEAK');
        }
    }
}

async function assertOpportunityPlacement(page, dialog) {
    // Let the actual open animation finish before measuring, not merely DOM visibility.
    await page.waitForTimeout(350);
    const bounds = await dialog.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
            width: innerWidth, height: innerHeight, translate: getComputedStyle(el).translate };
    });
    const failure = opportunityPlacementFailure(bounds);
    if (failure) throw new Error(failure);
}

async function assertShortDesktopNavigation(page) {
    const original = page.viewportSize();
    if (!original || original.width < 1024) throw new Error('CRM_SHORT_NAV_EXPECTED_DESKTOP');
    try {
        await page.setViewportSize({ width: original.width, height: 420 });
        const sidebar = page.locator('#crm-sidebar');
        const logout = sidebar.getByRole('button', { name: 'Sair do sistema', exact: true });
        const fullyVisible = node => {
            const r = node.getBoundingClientRect();
            const nav = node.closest('nav')?.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 &&
                (!nav || (r.top >= nav.top - 1 && r.bottom <= nav.bottom + 1));
        };
        if (!(await logout.evaluate(fullyVisible))) throw new Error('CRM_SHORT_NAV_LOGOUT_CLIPPED');
        const links = sidebar.locator('nav:visible a');
        for (const link of await links.all()) {
            await link.focus();
            if (!(await link.evaluate(fullyVisible))) throw new Error('CRM_SHORT_NAV_LINK_CLIPPED');
        }
        await logout.focus();
        if (!(await logout.evaluate(fullyVisible))) throw new Error('CRM_SHORT_NAV_LOGOUT_CLIPPED');
    } finally {
        await page.setViewportSize(original);
    }
}

/** Verify a shared detail shell before any business-specific assertions. */
async function assertSharedDetailShell(dialog, layout) {
    const valid=await dialog.evaluate((node,layout)=>{
        const header=node.querySelector('[data-slot="detail-dialog-header"]');
        const actions=header?.querySelector('[data-slot="detail-dialog-actions"]');
        const title=header?.querySelector('[data-slot="dialog-title"]');
        if(node.dataset.detailLayout!==layout||!header||!actions||!title)return false;
        const rect=node.getBoundingClientRect();
        const h=header.getBoundingClientRect();
        const inside=(r,b)=>r.width>0&&r.height>0&&r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1;
        return getComputedStyle(node).display==='flex'&&
            rect.left>=-1&&rect.right<=innerWidth+1&&rect.top>=-1&&rect.bottom<=innerHeight+1&&
            inside(h,rect)&&inside(actions.getBoundingClientRect(),h)&&
            [...actions.querySelectorAll('button')].every(b=>inside(b.getBoundingClientRect(),h))&&
            node.scrollWidth<=node.clientWidth+1;
    },layout);
    if(!valid)throw new Error('CRM_SHARED_DETAIL_SHELL_FAILED');
}

/** Read-only actual account detail states, never invoke an edit or provider. */
async function assertAccountDetails(page,source,capture,artifactDir,prefix) {
    const opener=page.getByRole('table',{name:'Empresas',exact:true}).getByRole('button',{name:/^Abrir empresa /}).first();
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog=page.locator('[data-qa-region="account-dialog"]');
    await dialog.waitFor({state:'visible',timeout:8000});
    await dialog.evaluate(async node=>{
        const animations=node.getAnimations({subtree:true}).filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime));
        await Promise.allSettled(animations.map(a=>a.finished));
    });
    await assertSharedDetailShell(dialog,'record');
    for(const [label,slug] of [[/^Visão Geral/,'overview'],[/^Contatos/,'contacts'],[/^Filiais/,'branches']]){
        const tab=dialog.getByRole('tab',{name:label});
        await tab.click();
        const panel=dialog.getByRole('tabpanel');
        await panel.waitFor({state:'visible'});
        const fits=await dialog.evaluate(node=>{
            const list=node.querySelector('[data-slot="tabs-list"]');
            const active=node.querySelector('[role="tabpanel"][data-state="active"]');
            if(!list||!active)return false;
            const bounds=list.getBoundingClientRect();
            const root=node.getBoundingClientRect();
            const content=active.getBoundingClientRect();
            return [...list.querySelectorAll('[role="tab"]')].every(tab=>{
                const box=tab.getBoundingClientRect();
                return box.width>0&&box.left>=bounds.left-1&&box.right<=bounds.right+1&&box.top>=bounds.top-1&&box.bottom<=bounds.bottom+1&&tab.scrollWidth<=tab.clientWidth+1;
            })&&content.height>0&&content.bottom<=root.bottom+1&&active.scrollWidth<=active.clientWidth+1;
        });
        if(!fits||await tab.getAttribute('aria-selected')!=='true')throw new Error('CRM_ACCOUNT_DETAIL_SECTION_LAYOUT');
        // The actual numeric badges must have a solid semantic surface and
        // at least WCAG AA text contrast, on active and inactive tabs alike.
        // Canvas normalizes computed CSS Color 4 values to sRGB for this check.
        const countContrast=await dialog.evaluate(node=>{
            const badges=[...node.querySelectorAll('[data-slot="tabs-count"]')];
            const canvas=document.createElement('canvas');
            canvas.width=canvas.height=1;
            const ctx=canvas.getContext('2d',{willReadFrequently:true});
            if(!ctx||!badges.length)return false;
            const rgba=color=>{
                ctx.clearRect(0,0,1,1);
                ctx.fillStyle='rgba(0,0,0,0)';
                ctx.fillStyle=color;
                ctx.fillRect(0,0,1,1);
                return [...ctx.getImageData(0,0,1,1).data];
            };
            const luminance=rgb=>rgb.slice(0,3).map(c=>{
                const v=c/255;
                return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4;
            }).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
            const probe=document.createElement('span');
            probe.style.backgroundColor='var(--secondary)';
            probe.style.color='var(--secondary-foreground)';
            node.appendChild(probe);
            const expected=getComputedStyle(probe);
            const surface=expected.backgroundColor;
            const textColor=expected.color;
            probe.remove();
            return badges.every(badge=>{
                const css=getComputedStyle(badge);
                const bg=rgba(css.backgroundColor),fg=rgba(css.color);
                const a=luminance(bg),b=luminance(fg);
                const ratio=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
                const bounds=badge.getBoundingClientRect();
                const tab=badge.closest('[role="tab"]')?.getBoundingClientRect();
                return !!tab&&bounds.width>0&&bounds.height>0&&
                    bounds.left>=tab.left-1&&bounds.right<=tab.right+1&&
                    css.backgroundColor===surface&&css.color===textColor&&
                    bg[3]===255&&fg[3]===255&&ratio>=4.5&&
                    /^\d+$/.test(badge.textContent.trim());
            });
        });
        if(!countContrast)throw Error('CRM_ACCOUNT_TAB_COUNT_CONTRAST');
        const audit=await runAxe(page,source);
        if(capture)await page.screenshot({path:resolve(artifactDir,prefix+'-'+slug+'.png'),fullPage:true});
        if(audit.violationsCount+audit.incompleteCount){
            process.stderr.write('CRM_ACCOUNT_DETAIL_AXE='+JSON.stringify({state:slug,violations:audit.violations,incomplete:audit.incomplete})+'\n');
            throw new Error('CRM_ACCOUNT_DETAIL_AXE_FAILED');
        }
    }
    await assertOpportunityDialogKeyboard(page,opener);
}

async function assertOpportunityDialogKeyboard(page, opener, closeAction) {
    const dialog = page.getByRole('dialog');
    const shell = page.locator('[data-slot="crm-dashboard-shell"]');
    if (!(await shell.evaluate(element => element.inert))) {
        throw new Error('Opportunity dialog background is not inert.');
    }
    await dialog.locator('button:not([disabled])').first().focus();
    for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        const isolated = await page.evaluate(() => {
            const active = document.activeElement;
            const dialog = document.querySelector('[role="dialog"]');
            return Boolean(active && dialog?.contains(active) && !active.closest('[aria-hidden="true"], [inert]'));
        });
        if (!isolated) throw new Error('Opportunity dialog leaked focus outside active modal.');
    }
    if(closeAction)await closeAction();else await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
    // Restoration happens on the frame following shell cleanup, so
    // wait for the actual focus state rather than racing the animation.
    const returnedToOpener = await opener.evaluate(element => new Promise(resolve => {
        let frames = 0;
        const check = () => {
            if (document.activeElement === element) return resolve(true);
            if (++frames > 60) return resolve(false);
            requestAnimationFrame(check);
        };
        check();
    }));
    if (!returnedToOpener) throw new Error('Opportunity dialog did not restore focus to opener.');
    if (await shell.evaluate(element => element.inert)) {
        throw new Error('Opportunity dialog left application shell inert after closing.');
    }
}

// The Service Desk action is a popup button, not a permanent IDREF to a
// portal that is unmounted while closed. Exercise both actual DOM states.
async function assertServiceDeskCreateDialog(page,source,capture,artifactDir,screenshotName) {
    const queue=page.getByRole('region',{name:'Lista de chamados'});
    const opener=page.getByRole('button',{name:'Novo chamado',exact:true});
    const form=page.getByRole('form',{name:'Novo chamado'});
    await queue.waitFor({state:'visible',timeout:8000});
    async function assertClosed(){
        if(await form.count())throw Error('CRM_SD_QUEUE_NOT_PRIMARY');
        const valid=await opener.evaluate(node=>
            node.getAttribute('aria-haspopup')==='dialog' &&
            (node.getAttribute('aria-controls')||'').trim().split(/\s+/).filter(Boolean)
                .every(id=>document.getElementById(id)!==null));
        if(!valid)throw Error('CRM_SD_CREATE_OPENER_ARIA');
    }
    await assertClosed();
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog=page.getByRole('dialog',{name:'Novo chamado',exact:true});
    await dialog.waitFor({state:'visible'});
    await form.waitFor({state:'visible'});
    // Let the actual finite dialog entrance finish before measuring or auditing.
    await dialog.evaluate(async node=>{
        const animations=node.getAnimations({subtree:true}).filter(a=>
            Number.isFinite(a.effect?.getComputedTiming().endTime));
        await Promise.allSettled(animations.map(a=>a.finished));
    });
    const geometry=await dialog.evaluate(node=>{
        const box=node.getBoundingClientRect();
        const submit=node.querySelector('button[type="submit"]')?.getBoundingClientRect();
        const ids=(node.getAttribute('aria-describedby')||'').trim().split(/\s+/).filter(Boolean);
        const description=ids.length===1?document.getElementById(ids[0]):null;
        const descBounds=description?.getBoundingClientRect();
        return {
            fits:box.left>=-1&&box.right<=innerWidth+1&&box.top>=-1&&box.bottom<=innerHeight+1&&
                !!submit&&submit.top>=box.top-1&&submit.bottom<=box.bottom+1,
            description:!!description&&node.contains(description)&&!!description.textContent?.trim()&&
                !!descBounds&&descBounds.width>0&&descBounds.height>0&&
                descBounds.top>=box.top-1&&descBounds.bottom<=box.bottom+1&&
                getComputedStyle(description).backgroundColor===getComputedStyle(description.parentElement).backgroundColor&&
                getComputedStyle(description).backgroundColor!=='rgba(0, 0, 0, 0)'
        };
    });
    if(!geometry.fits)throw Error('CRM_SD_CREATE_DIALOG_CLIPPED');
    if(!geometry.description)throw Error('CRM_SD_CREATE_DESCRIPTION_SURFACE');
    if(!await assertFormDialogComposition(dialog))throw Error('CRM_SD_SHARED_FORM_COMPOSITION');
    await assertAutomationDialogIsolation(page,dialog);
    const audit=await runAxe(page,source);
    if(capture)await page.screenshot({path:resolve(artifactDir,screenshotName),fullPage:true});
    await assertOpportunityDialogKeyboard(page,opener);
    await queue.waitFor({state:'visible'});
    await assertClosed();
    return audit;
}

async function assertOpportunitySections(page, dialog, capture, artifactDir, screenshotPrefix, source) {
    // A secondary destination belongs to the labelled region selected by the
    // combobox, not to a Radix tabpanel whose trigger does not exist.
    const assertSecondaryRegion = async (slug, expectedLabel) => {
        const region = dialog.locator(`[data-qa-secondary-section="${slug}"]`);
        await region.waitFor({ state: 'visible', timeout: 7_000 });
        const valid = await region.evaluate((node, label) => {
            const danglingIdRef = [...node.querySelectorAll('[aria-labelledby]')]
                .some(child => (child.getAttribute('aria-labelledby') || '')
                    .trim().split(/\s+/).filter(Boolean)
                    .some(id => !document.getElementById(id)));
            return node.getAttribute('role') === 'region' &&
                node.getAttribute('aria-label') === label &&
                !node.hasAttribute('aria-labelledby') &&
                !node.closest('[role="tabpanel"]') &&
                !danglingIdRef;
        }, expectedLabel);
        if (!valid) throw new Error('Opportunity overflow section has invalid ARIA region semantics.');
        return region;
    };
    const tabs = ['Resumo', 'Produtos', 'Propostas'];
    for (const label of tabs) {
        const tab = dialog.getByRole('tab', { name: label, exact: true });
        if (!(await tab.isVisible())) {
            throw new Error('A primary opportunity section is not visible on this viewport.');
        }
        const readable = await tab.evaluate(node => {
            const label = node.querySelector('span');
            if (!label) return false;
            const range = document.createRange();
            range.selectNodeContents(label);
            const outer = node.getBoundingClientRect();
            return [...range.getClientRects()].every(rect => rect.left >= outer.left - 1 && rect.right <= outer.right + 1 && rect.top >= outer.top - 1 && rect.bottom <= outer.bottom + 1);
        });
        if (!readable) throw new Error('CRM_DEAL_PRIMARY_LABEL_CLIPPED');
        await tab.click();
        if (await tab.getAttribute('data-state') !== 'active') {
            throw new Error('A primary opportunity section did not activate when selected.');
        }
    }
    const barOverflows = await dialog.locator('[data-qa-region="deal-tabs"]').evaluate(element =>
        element.scrollWidth > element.clientWidth + 1
    );
    if (barOverflows) throw new Error('Opportunity section navigation overflows the viewport.');

    const more = dialog.getByRole('combobox', { name: 'Outras seções da oportunidade' });
    const moreReadable = await more.evaluate(node => {
        const label = node.querySelector('[data-slot="select-value"]');
        const icon = node.querySelector('svg');
        if (!label || !icon) return false;
        const range = document.createRange(); range.selectNodeContents(label);
        const outer = node.getBoundingClientRect();
        const iconBounds = icon.getBoundingClientRect();
        return [...range.getClientRects()].every(rect => rect.left >= outer.left - 1 && rect.right <= iconBounds.left + 1);
    });
    if (!moreReadable) throw new Error('CRM_DEAL_MORE_LABEL_CLIPPED');
    await more.click();
    for (const label of ['Parceiros', 'Clientes', 'Documentos', 'Comunicações', 'Histórico']) {
        if (!(await page.getByRole('option', { name: label, exact: true }).isVisible())) {
            throw new Error('An existing opportunity section is not reachable from the overflow menu.');
        }
    }
    await page.getByRole('option', { name: 'Histórico', exact: true }).click();
    await assertSecondaryRegion('history', 'Histórico');
    await dialog.getByText('Atividades registradas', { exact: true }).first()
        .waitFor({ state: 'visible', timeout: 5_000 });
    // A secondary destination cannot leave a misleading primary tab selected.
    const stalePrimary = await dialog.locator('[data-qa-region="deal-tabs"] [role="tab"]')
        .evaluateAll(nodes => nodes.some(node =>
            node.getAttribute('aria-selected') === 'true' ||
            node.getAttribute('data-section-selected') === 'true'
        ));
    if (stalePrimary) throw new Error('Opportunity navigation incorrectly highlights a primary tab in a secondary section.');
    // ARIA-only assertions missed a still-blue Propostas pill in real
    // screenshot evidence for 340e0113. Assert computed rendering too.
    const visuallySelectedPrimary = await dialog.locator('[data-qa-region="deal-tabs"] [role="tab"]')
        .evaluateAll(nodes => {
            const sample = document.createElement('span');
            sample.style.backgroundColor = 'var(--primary)';
            document.body.appendChild(sample);
            const primary = getComputedStyle(sample).backgroundColor;
            sample.remove();
            return nodes.some(node => getComputedStyle(node).backgroundColor === primary);
        });
    if (visuallySelectedPrimary) throw new Error('Opportunity navigation visually highlights a primary tab in a secondary section.');
    if (capture) {
        await page.screenshot({ path: resolve(artifactDir, screenshotPrefix + '-history.png'), fullPage: true });
    }
    // Navigate the actual nested partner and stakeholder panels without writes.
    for (const item of [
        { label: 'Parceiros', heading: 'Ecosistema de Parceiros', slug: 'partners' },
        { label: 'Clientes', heading: 'Clientes e contatos', slug: 'stakeholders' },
    ]) {
        await more.click();
        await page.getByRole('option', { name: item.label, exact: true }).click();
        const region = await assertSecondaryRegion(item.slug, item.label);
        await page.waitForTimeout(500);
        // Capture the actual isolated fixture even if its heading, layout or audit fails.
        if (capture) await page.screenshot({ path: resolve(artifactDir, screenshotPrefix + '-' + item.slug + '.png'), fullPage: true });
        try {
            await region.getByRole('heading', { level: 3, name: item.heading, exact: true })
                .waitFor({ state: 'visible', timeout: 7_000 });
        } catch (error) {
            if (error?.name !== 'TimeoutError') throw error;
            throw new Error(item.slug === 'stakeholders'
                ? 'CRM_DEAL_STAKEHOLDERS_HEADING_MISSING'
                : 'CRM_DEAL_PARTNERS_HEADING_MISSING');
        }
        await assertLayout(page);
        if (item.slug === 'partners') {
            const noteFits = await dialog.locator('[data-qa-region="deal-partner-manufacturer-note"]').evaluateAll(notes => notes.every(note => {
                const outer = note.getBoundingClientRect();
                return [...note.querySelectorAll('p')].every(p => {
                    const range = document.createRange(); range.selectNodeContents(p);
                    return [...range.getClientRects()].every(r => r.left >= outer.left - 1 && r.right <= outer.right + 1 && r.top >= outer.top - 1 && r.bottom <= outer.bottom + 1);
                });
            }));
            if (!noteFits) throw new Error('CRM_DEAL_PARTNER_NOTE_CLIPPED');
        }
        const audit = await runAxe(page, source);
        if (audit.violationsCount || audit.incompleteCount) {
            // Sanitized axe data: allowlisted rule names and computed styles only.
            // Describe ONLY the structure of dialog ARIA IDREF wiring; never
            // print element IDs, text, selectors, URLs or customer records.
            const dialogAria = await dialog.evaluate(element => {
                const attrNames = ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns'];
                const references = attrNames.flatMap(name => {
                    const present = (element.getAttribute(name) || '').trim();
                    return present ? [{
                        attribute: name,
                        numberOfReferences: present.split(/\s+/).length,
                        allTargetsExist: present.split(/\s+/).every(id => Boolean(document.getElementById(id))),
                    }] : [];
                });
                const title = element.querySelector('[data-slot="dialog-title"]');
                const description = element.querySelector('[data-slot="dialog-description"]');
                const ariaAttributeNames = Array.from(element.attributes)
                    .map(attribute => attribute.name)
                    .filter(name => /^aria-[a-z-]+$/.test(name))
                    .sort();
                // Names and booleans only: no ARIA attribute values or deal data.
                return { references, hasTitle: Boolean(title),
                    hasDescription: Boolean(description),
                    hasDirectAccessibleName: Boolean(element.getAttribute('aria-label')?.trim()),
                    ariaAttributeNames };

            });
            // Read-only, fail-closed diagnostic. Compare axe's rule behavior
            // for the actual name and a neutral literal. Restore the DOM
            // immediately; the ORIGINAL full audit still fails unchanged.
            const ariaProbe = await page.evaluate(async () => {
                const root = document.querySelector('[data-qa-region="deal-dialog"]');
                if (!root || !window.axe) return { available: false };
                const original = root.getAttribute('aria-label');
                const results = [];
                try {
                    for (const label of ['original', 'neutral-test-label']) {
                        if (label === 'neutral-test-label') {
                            root.setAttribute('aria-label', 'Detalhes da oportunidade');
                        }
                        const report = await window.axe.run(root, {
                            runOnly: { type: 'rule', values: ['aria-valid-attr-value'] },
                        });
                        const first = report.incomplete.find(entry => entry.id === 'aria-valid-attr-value');
                        const firstCheck = first?.nodes?.[0]?.all?.[0] || null;
                        const data = firstCheck?.data;
                        const messageKey = data && typeof data === 'object' &&
                            typeof data.messageKey === 'string' &&
                            ['noId', 'noIdShadow', 'ariaCurrent', 'idrefs', 'empty', 'controlsWithinPopup'].includes(data.messageKey)
                            ? data.messageKey : 'unclassified';
                        // Axe targets can be multi-segment paths into shadow DOM
                        // or frames. Treating target[0] as the final element may
                        // falsely attribute a child failure to DialogContent.
                        // Resolve the path IN MEMORY and report structure only.
                        const node = first?.nodes?.[0] || null;
                        const target = node?.target || [];
                        const resolveTarget = () => {
                            let tree = document;
                            let found = null;
                            for (let outer = 0; outer < target.length; outer += 1) {
                                const segment = target[outer];
                                const selectors = Array.isArray(segment) ? segment : [segment];
                                for (let idx = 0; idx < selectors.length; idx += 1) {
                                    if (!tree || typeof selectors[idx] !== 'string') return null;
                                    try { found = tree.querySelector(selectors[idx]); }
                                    catch { return null; }
                                    if (!found) return null;
                                    if (idx < selectors.length - 1) tree = found.shadowRoot;
                                }
                                if (outer < target.length - 1) tree = found.contentDocument;
                            }
                            return found;
                        };
                        const actual = resolveTarget();
                        const relevantAria = ['aria-label', 'aria-labelledby', 'aria-describedby',
                            'aria-controls', 'aria-owns', 'aria-errormessage'];
                        const ariaAttributes = actual ? relevantAria.filter(name => actual.hasAttribute(name)) : [];
                        const checkText = typeof data?.needsReview === 'string' ? data.needsReview : '';
                        // Parse ONLY in memory. NEVER log any ID, raw attribute value,
                        // HTML, CSS selector, customer title or personal information.
                        const referenceMatch = /^aria-([a-z-]+)="([^"]*)"\s*$/.exec(checkText);
                        const ids = referenceMatch ? referenceMatch[2].trim().split(/\s+/).filter(Boolean) : [];
                        const treeRoot = actual?.getRootNode?.();
                        const sourceAttribute = referenceMatch ? 'aria-' + referenceMatch[1] : 'other';
                        const targetInfo = {
                            targetLayers: Array.isArray(target) ? target.length : 0,
                            nestedSelectorLayers: Array.isArray(target)
                                ? target.filter(Array.isArray).map(part => part.length) : [],
                            actualResolved: Boolean(actual),
                            actualTag: actual && ['div','button','span','input','select','textarea',
                                'section','dialog','a','p','svg'].includes(actual.localName)
                                ? actual.localName : 'other',
                            isDialogContent: actual === root,
                            insideDialog: Boolean(actual && root.contains(actual)),
                            insideShadowRoot: Boolean(treeRoot && treeRoot !== document),
                            ariaAttributes,
                            htmlHadLabelledby: Boolean(node?.html && /\baria-labelledby\s*=/.test(node.html)),
                            referencedAttribute: relevantAria.includes(sourceAttribute) ? sourceAttribute : 'other',
                            referenceCount: ids.length,
                            referencesPresentInDocument: ids.map(id => Boolean(document.getElementById(id))),
                            referencesInOwnTree: ids.map(id => Boolean(treeRoot?.getElementById?.(id))),
                            currentAttributeMatchesCheck: Boolean(actual &&
                                sourceAttribute !== 'other' && actual.getAttribute(sourceAttribute) ===
                                    (referenceMatch ? referenceMatch[2] : null)),
                        };
                        results.push({ label, incomplete: report.incomplete.length,
                            violations: report.violations.length, passed: report.passes.length,
                            messageKey, targetInfo });
                    }
                } catch {
                    results.push({ label: 'probe-exception', incomplete: null,
                        violations: null, passed: null, messageKey: 'unclassified' });
                } finally {
                    if (original === null) root.removeAttribute('aria-label');
                    else root.setAttribute('aria-label', original);
                }
                return { available: true, results, axeVersion: window.axe.version };
            });
            // The engine reported noIdShadow on an absent aria-labelledby.
            // Inspect only attribute NAMES and IDREF presence/counts so the
            // failure can be distinguished from stale axe virtual-node state.
            const idrefProbe = await dialog.evaluate(root => {
                const ariaNames = ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns'];
                const refs = ariaNames.map(name => {
                    const value = root.getAttribute(name);
                    const parts = value ? value.trim().split(/\s+/).filter(Boolean) : [];
                    return { name, present: value !== null, count: parts.length,
                        allInSameTree: parts.every(id => root.getRootNode().getElementById?.(id) !== null),
                        duplicateIds: parts.some(id => document.querySelectorAll('[id]').length > 0 &&
                            Array.from(document.querySelectorAll('[id]')).filter(el => el.id === id).length > 1) };
                });
                const aom = root.ariaLabelledByElements;
                return { refs, aomSupported: aom !== undefined,
                    aomCount: Array.isArray(aom) ? aom.length : null };
            });
            process.stderr.write('CRM_B4_COMMERCIAL_A11Y_DIAGNOSTIC=' +
                JSON.stringify({ state: item.slug, violations: audit.violations,
                    incomplete: audit.incomplete, dialogAria, ariaProbe, idrefProbe }) + '\n');
            throw new Error('COMMERCIAL_FAMILY_ACCESSIBILITY_FAILED: ' + item.slug);
        }
        if (capture) {
            await page.screenshot({
                path: resolve(artifactDir, screenshotPrefix + '-' + item.slug + '.png'),
                fullPage: true,
            });
        }
    }
    // Exercise the remaining secondary destinations without changing records.
    for (const item of [
        { label: 'Documentos', slug: 'documents' },
        { label: 'Comunicações', slug: 'omnichannel' },
    ]) {
        await more.click();
        await page.getByRole('option', { name: item.label, exact: true }).click();
        await assertSecondaryRegion(item.slug, item.label);
    }
    const summary = dialog.getByRole('tab', { name: 'Resumo', exact: true });
    await summary.click();
    await dialog.getByText('Detalhes da oportunidade', { exact: true }).first()
        .waitFor({ state: 'visible', timeout: 5_000 });
    if (await summary.getAttribute('aria-selected') !== 'true') {
        throw new Error('Opportunity summary tab was not selected after returning from History.');
    }
}

// Every migrated Goals family must be exercised in the REAL authenticated CRM
// on both viewport sizes and themes, not only captured on its default tab.
// This helper is read-only: it never creates a campaign, pays a commission,
// updates a goal or persists a planning scenario.
async function assertGoalsFamilyStates(page, source, capture, artifactDir, screenshotPrefix) {
    const states = [
        { name: 'Regras de Comissão', landmark: 'Selecione o Usuário', slug: 'commissions' },
        { name: 'Gestão de Campanhas', landmark: 'Nova Campanha', slug: 'campaigns' },
        { name: 'Planejamento Financeiro', landmark: 'Metas e Sazonalidade', slug: 'planning' },
        { name: 'Extrato de Comissões', landmark: null, slug: 'statement' },
    ];
    let checked = 0;
    const goalsA11yFailures = [];
    const audit = async (state) => {
        await assertLayout(page);
        const report = await runAxe(page, source);
        if (report.violationsCount || report.incompleteCount) {
            // Existing runAxe output contains ONLY allowlisted rule IDs,
            // tag names, booleans and sanitized numeric computed styles.
            // Never print axe raw targets, text, HTML, URLs or user data.
            process.stderr.write('CRM_B4_GOALS_A11Y_DIAGNOSTIC=' + JSON.stringify({
                state,
                violations: report.violations,
                incomplete: report.incomplete,
            }) + '\n');
            goalsA11yFailures.push(state);
        }
        if (capture) {
            await page.screenshot({
                path: resolve(artifactDir, screenshotPrefix + '-' + state + '.png'),
                fullPage: true,
            });
        }
        checked += 1;
    };
    for (const state of states) {
        const trigger = page.getByRole('tab', { name: state.name, exact: true });
        await trigger.click();
        if (await trigger.getAttribute('aria-selected') !== 'true') {
            throw new Error('GOALS_FAMILY_TAB_NOT_SELECTED: ' + state.slug);
        }
        if (state.landmark) {
            await page.getByText(state.landmark, { exact: false }).first()
                .waitFor({ state: 'visible', timeout: 10_000 });
        } else {
            await page.getByRole('table').first().waitFor({ state: 'visible', timeout: 10_000 });
        }
        // Wait for the real Radix tab and nested panel fade transitions to settle.
        // Axe still checks the final rendered styles and rejects every real defect.
        await page.waitForTimeout(800);
        await page.evaluate(() => document.fonts.ready);
        await audit(state.slug);
        if (state.slug === 'planning') {
            await page.getByRole('button', { name: /Equipe & Folha de Pagamento/ }).click();
            const staffMenuTrigger = page.getByRole('button', { name: /^Ações do cargo / }).first();
            const staffMenuLabel = await staffMenuTrigger.getAttribute('aria-label');
            await staffMenuTrigger.focus(); await staffMenuTrigger.press('Enter');
            const staffMenu = page.getByRole('menu', { name: staffMenuLabel, exact: true });
            await staffMenu.waitFor({state:'visible'});
            await auditOpenRowMenu(page, staffMenu, source, capture, artifactDir, screenshotPrefix+'-staff-menu');
            await audit('staff');
            await page.getByRole('button', { name: 'Curva de Sazonalidade', exact: true }).click();
            await page.getByText('Distribuição Sazonal (Ano)', { exact: false }).first()
                .waitFor({ state: 'visible', timeout: 10_000 });
            await page.locator('.recharts-bar-rectangle path').first().waitFor({
                state: 'attached', timeout: 10_000,
            });
            const correctlyThemedBar = await page.evaluate(() => {
                const bar = document.querySelector('.recharts-bar-rectangle path');
                if (!bar) return false;
                const sample = document.createElement('span');
                sample.style.color = 'var(--primary)';
                document.body.appendChild(sample);
                const expected = getComputedStyle(sample).color;
                sample.remove();
                return getComputedStyle(bar).fill === expected;
            });
            if (!correctlyThemedBar) {
                throw new Error('GOALS_CHART_COLOR_NOT_PROPAGATED: chart fill must use current primary token');
            }
            await page.waitForTimeout(500);
            await audit('seasonality');
        }
    }
    if (goalsA11yFailures.length) {
        throw new Error('GOALS_FAMILY_ACCESSIBILITY_FAILED: ' + goalsA11yFailures.join(', '));
    }
    return checked;
}

async function login(page, baseUrl, account, options = {}) {
    await page.goto(routeUrl(baseUrl, '/login'), { waitUntil: 'networkidle' });
    // Before entering any credentials, prove the REAL unauthenticated Next.js
    // login screen in both themes/viewport sizes. Captures contain no email,
    // password or personally identifying values. Test-only classes are restored.
    if (options.inspectLogin) {
        const originalViewport = page.viewportSize();
        const originalDark = await page.locator('html').evaluate(node => node.classList.contains('dark'));
        try {
            for (const viewport of viewports) {
                await page.setViewportSize(viewport);
                for (const theme of ['light', 'dark']) {
                    await page.locator('html').evaluate((node, dark) => node.classList.toggle('dark', dark), theme === 'dark');
                    // Let global light/dark color transitions finish so axe
                    // audits stable computed colors, not animation midpoints.
                    await page.waitForTimeout(750);
                    await page.getByRole('button', { name: 'Entrar no Sistema' }).waitFor({ state: 'visible' });
                    // The login page intentionally has no dashboard navigation.
                    // Its own layout gate checks clipping without requiring CRM shell.
                    const overflow = await page.evaluate(() =>
                        document.documentElement.scrollWidth > window.innerWidth + 1);
                    const audit = await runAxe(page, options.source);
                    if (overflow || audit.violationsCount || audit.incompleteCount) {
                        // Keep the strict fail-closed result, but still audit the
                        // complete 22-route matrix instead of stopping after login.
                        a11yFailureCount += 1;
                        a11yFailedRoutes.add('/login');
                        const finding = {
                            profileIndex: 0, route: '/login',
                            viewport: viewport.name, theme, layoutOverflow: overflow,
                            violations: audit.violations, incomplete: audit.incomplete,
                        };
                        if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                            results.failures.push(finding);
                            process.stderr.write('CRM_B4_LOGIN_A11Y_DIAGNOSTIC=' +
                                JSON.stringify(finding) + '\n');
                        }
                    }
                    if (options.capture) {
                        await page.screenshot({ path: resolve(options.artifactDir,
                            `login-${viewport.name}-${theme}.png`), fullPage: true });
                    }
                }
            }
        } finally {
            await page.locator('html').evaluate((node, dark) => node.classList.toggle('dark', dark), originalDark);
            if (originalViewport) await page.setViewportSize(originalViewport);
        }
    }
    await page.locator('input[name="email"]').fill(account.email);
    await page.locator('input[name="password"]').fill(account.password);
    await page.getByRole('button', { name: 'Entrar no Sistema' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}

const results = { version: 2, profiles: [], failures: [] };
const MAX_A11Y_DIAGNOSTICS = 32;
let a11yFailureCount = 0;
let routeCaseFailureCount = 0;
const a11yFailedRoutes = new Set();
let browser;
try {
    // This reads the checked-out candidate, not GitHub's PR merge SHA. The
    // workflow explicitly checks out the head SHA before this runner starts.
    const candidateSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    if (!/^[a-f0-9]{40}$/i.test(candidateSha)) throw new Error('Could not determine the checked-out candidate SHA.');
    const { baseUrl, local } = validateEnvironment();
    const accounts = parseAccounts();
    // Local Next.js can still point at a live backend. Require the same explicit
    // synthetic-backend approval before a local or remote authenticated session.
    // This flag is a human approval gate, not proof of isolation by itself.
    if (process.env.CRM_E2E_BACKEND_ISOLATED !== 'true') {
        throw new Error('A separate synthetic QA backend must be approved before authenticated E2E.');
    }
    if (!local) {
        await verifyVercelPreview({
            baseUrl: baseUrl.href,
            deploymentId: process.env.CRM_E2E_DEPLOYMENT_ID,
            expectedSha: process.env.CRM_E2E_EXPECTED_SHA,
            expectedBranch: process.env.CRM_E2E_EXPECTED_BRANCH,
            projectId: process.env.CRM_E2E_VERCEL_PROJECT_ID,
            teamId: process.env.CRM_E2E_VERCEL_TEAM_ID,
            token: process.env.VERCEL_TOKEN,
        });
    }
    const { chromium } = await loadPlaywright();
    const source = await axeSource();
    const artifactDir = process.env.CRM_E2E_ARTIFACT_DIR ? resolve(process.env.CRM_E2E_ARTIFACT_DIR) : null;
    const capture = process.env.CRM_E2E_CAPTURE_SANITIZED === 'true';
    if (capture && !artifactDir) throw new Error('CRM_E2E_ARTIFACT_DIR is required when screenshots are enabled.');
    if (artifactDir) await mkdir(artifactDir, { recursive: true });

    const launchOptions = { headless: true };
    if (process.env.CHROME_PATH) launchOptions.executablePath = process.env.CHROME_PATH;
    browser = await chromium.launch(launchOptions);
    for (const [profileIndex, account] of accounts.entries()) {
        const context = await browser.newContext();
        // Bypass only the Vercel deployment's outer SSO layer, never CRM Auth.
        // A cross-origin request (e.g. to Supabase) must NEVER receive the secret.
        if (!local) {
            const bypass = process.env.CRM_B4_PROTECTION_BYPASS;
            if (!/^[a-f0-9]{32}$/.test(bypass || '')) {
                throw new Error('Protected QA deployment requires ephemeral Vercel SSO authorization.');
            }
            await context.route('**/*', async (route) => {
                const requestedUrl = new URL(route.request().url());
                if (requestedUrl.origin !== baseUrl.origin) {
                    await route.continue();
                    return;
                }
                await route.continue({
                    headers: {
                        ...route.request().headers(),
                        'x-vercel-protection-bypass': bypass,
                    },
                });
            });
        }
        const page = await context.newPage();
        await login(page, baseUrl, account, { inspectLogin: local && profileIndex === 0, source, capture, artifactDir });
        if (!Array.isArray(account.routes) || account.routes.length === 0 || !account.routes.every((route) => defaultRoutes.includes(route))) {
            throw new Error('Every test profile must define one or more valid routes from the verified CRM inventory.');
        }
        const profileResult = { label: account.label, routeCount: account.routes.length, checks: [] };
        if (account.routes.includes('/dashboard') && account.routes.includes('/pipeline')) {
            await assertMobileNavigation(page, baseUrl);
            profileResult.checks.push({ route: '/dashboard', viewport: 'mobile', theme: 'system', mobileMenuNavigation: 'passed' });
        } else {
            profileResult.checks.push({ viewport: 'mobile', theme: 'system', mobileMenuNavigation: 'not-applicable-for-profile' });
        }
        for (const route of account.routes) {
            for (const viewport of viewports) {
                await page.setViewportSize(viewport);
                for (const theme of ['light', 'dark']) {
                    // Keep the isolated authenticated matrix running after a failing
                    // interaction or layout assertion. A failed case remains a hard
                    // gate; the next case starts from a fresh document via goto.
                    let phase = 'navigation';
                    let authenticatedDocument = false;
                    try {
                    const response = await page.goto(routeUrl(baseUrl, route), { waitUntil: 'networkidle' });
                    if (!response?.ok()) throw new Error(`Authenticated route returned an unsuccessful HTTP status: ${route}.`);
                    if (page.url().includes('/login')) throw new Error(`Authenticated route redirected to login: ${route}`);
                    authenticatedDocument = true;
                    phase = 'theme';
                    await setTheme(page, theme,
                        local && profileIndex === 0 && route === '/leads' && viewport.name === 'desktop');
                    phase = 'token-propagation';
                    if (local && profileIndex === 0 &&
                        ['/leads', '/contacts', '/activities'].includes(route)) {
                        const propagated = await assertDesignTokenPropagation(page);
                        if (propagated.length !== 11) {
                            throw new Error('Design-system propagation matrix is incomplete.');
                        }
                        profileResult.checks.push({
                            route, viewport: viewport.name, theme,
                            state: 'design-token-propagation',
                            primitiveCount: propagated.length, status: 'passed',
                        });
                    }
                    if (local && profileIndex === 0) {
                        phase = 'rendered-typography';
                        const typography = await assertRenderedTypography(page);
                        phase = 'workspace-token-propagation';
                        const tokens = await assertWorkspaceTokenCoverage(page);
                        profileResult.checks.push({ route, viewport: viewport.name, theme,
                            state: 'final-workspace-token-coverage', tokens, typography, status: 'passed' });
                        if (route === '/dashboard' && viewport.name === 'mobile') {
                            phase = 'mobile-menu-keyboard';
                            await assertMobileMenuKeyboard(page, source, capture, artifactDir,
                                account.label + '-navigation-mobile-' + theme + '.png');
                            profileResult.checks.push({ route, viewport: viewport.name, theme,
                                state: 'final-menu-keyboard', status: 'passed' });
                        }
                    }
                    phase = 'synthetic-fixture';
                    // The original pre-QA could report green even if a route
                    // rendered an empty product catalog. Local QA must prove
                    // that the actual seeded tenant data reached the Next.js page.
                    if (local && route === '/products') {
                        const expectedSku = profileIndex === 3 ? 'QA-ISOLATED-003' : 'QA-SRV-001';
                        try {
                            // The responsive table retains both the desktop cell and
                            // compact metadata in the DOM. Match the visible exact SKU
                            // inside the real catalog table, not the first DOM match.
                            await page.getByRole('table', { name: 'Produtos', exact: true })
                                .getByText(expectedSku, { exact: true }).and(page.locator(':visible'))
                                .waitFor({ state: 'visible', timeout: 12_000 });
                        } catch {
                            throw new Error('LOCAL_QA_FIXTURE_NOT_RENDERED: products; profile=' + profileIndex);
                        }
                    }
                    if (local && route === '/automations' && profileIndex === 0) {
                        try {
                            await page.getByText('Fluxo Inativo de Demonstração', { exact: true }).first()
                                .waitFor({ state: 'visible', timeout: 12_000 });
                        } catch {
                            throw new Error('LOCAL_QA_FIXTURE_NOT_RENDERED: automations');
                        }
                    }
                    phase = 'base-layout';
                    await assertLayout(page);
                    if(local&&route==='/inbox'){
                        // No real provider credentials in disposable QA. Verify
                        // the actual disconnected state; do not simulate Graph.
                        await page.getByRole('heading',{name:'Conecte sua conta Office 365',exact:true}).waitFor({state:'visible',timeout:8000});
                        if(await page.getByRole('button',{name:'Nova Mensagem',exact:true}).count())throw Error('INBOX_UNBOUND_COMPOSE_VISIBLE');
                    }
                    if (local && profileIndex === 0 && ['/service-desk', '/service-desk/knowledge'].includes(route)) {
                        // The isolated stack installs the actual module schema.
                        if(route==='/service-desk') {
                            const dialogAxe=await assertServiceDeskCreateDialog(page,source,capture,artifactDir,
                                account.label+'-service-desk-create-'+viewport.name+'-'+theme+'.png');
                            const dialogIssues=dialogAxe.violationsCount+dialogAxe.incompleteCount;
                            if(dialogIssues){
                                a11yFailureCount++;
                                a11yFailedRoutes.add('/service-desk?create');
                                const finding={profileIndex,route,state:'service-desk-create',viewport:viewport.name,theme,
                                    violations:dialogAxe.violations,incomplete:dialogAxe.incomplete};
                                if(results.failures.length<MAX_A11Y_DIAGNOSTICS)results.failures.push(finding);
                                process.stderr.write('CRM_SD_CREATE_AXE_DETAIL='+JSON.stringify(finding)+'\n');
                            }
                            profileResult.checks.push({route,state:'service-desk-create',viewport:viewport.name,theme,status:dialogIssues?'failed':'passed'});
                        } else await page.getByRole('heading',{name:'Novo rascunho',exact:true}).waitFor({state:'visible',timeout:8000});
                        if(await page.getByRole('alert').filter({hasText:'Acesso indisponível'}).count())throw Error('SERVICE_DESK_UNAVAILABLE');
                    }
                    await assertWorkspaceComposition(page, route);
                    if (local && profileIndex === 0) {
                        phase = 'shared-filter-composition';
                        await assertSharedFilterComposition(page, route);
                        if(['/settings','/integrations'].includes(route)){
                            phase='administrative-composition';
                            await assertAdministrativeComposition(page,route,source,capture,artifactDir,account.label+'-'+route.slice(1)+'-'+viewport.name+'-'+theme);
                            profileResult.checks.push({route,state:'administrative-composition',viewport:viewport.name,theme,status:'passed'});
                        }
                    }
                    if (route === '/dashboard') {
                        await assertDashboardDragHandles(page, viewport.name);
                        await assertDashboardVisualHierarchy(page);
                        if (local && profileIndex === 0) {
                            const recent = page.locator('[data-slot="dashboard-recent-deal"]');
                            await recent.filter({ hasText: 'Oportunidade Fictícia Servidores' }).filter({ hasText: 'Empresa Exemplo Aurora' }).first().waitFor({ state: 'visible', timeout: 8000 });
                        }
                        if (local && profileIndex === 0 && await page.locator('[data-qa-region="stats"]').count() !== 1) {
                            throw new Error('CRM_DASHBOARD_DUPLICATE_STATS_REGION');
                        }
                    }
                    if (local && profileIndex === 0 && viewport.name === 'desktop' && ['/dashboard', '/pipeline'].includes(route)) {
                        phase = 'short-desktop-navigation';
                        await assertShortDesktopNavigation(page);
                        profileResult.checks.push({ route, state: 'short-desktop-navigation', viewport: 'desktop', theme, status: 'passed' });
                    }
                    phase = 'keyboard-focus';
                    await assertSkipNavigation(page);
                    await assertKeyboardFocus(page);
                    phase = 'base-axe';
                    const axeReport = await runAxe(page, source);
                    const issues = axeReport.incompleteCount + axeReport.violationsCount;
                    if (issues) {
                        a11yFailureCount += 1;
                        a11yFailedRoutes.add(route);
                        // Continue the full approved profile/viewport/theme matrix on
                        // failure. The previous diagnostic shortcut hid later defects
                        // and required another human approval for each newly found issue.
                        // Bound stored diagnostics to avoid leaking excess QA metadata.
                        if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                            const finding = {
                                profileIndex, route, viewport: viewport.name, theme,
                                incompleteCount: axeReport.incompleteCount,
                                violationsCount: axeReport.violationsCount,
                                incomplete: axeReport.incomplete,
                                violations: axeReport.violations,
                            };
                            results.failures.push(finding);
                            // Only bounded allowlisted regions, tags and numeric CSS.
                            // Never record user data, HTML, selectors, URLs or secrets.
                            process.stderr.write('CRM_B4_A11Y_DIAGNOSTIC=' + JSON.stringify({
                                ...finding,
                                incomplete: finding.incomplete.map((rule) => ({
                                    ...rule, samples: rule.samples.slice(0, 4),
                                })),
                                violations: finding.violations.map((rule) => ({
                                    ...rule, samples: rule.samples.slice(0, 4),
                                })),
                            }) + '\n');
                        }
                    }
                    if (capture) await page.screenshot({ path: resolve(artifactDir, `${account.label}-${route.slice(1).replaceAll('/', '-') || 'root'}-${viewport.name}-${theme}.png`), fullPage: true });
                    profileResult.checks.push({ route, viewport: viewport.name, theme, axeStatus: issues ? 'failed' : 'passed' });
                    phase = 'workspace-layout';
                    // Shared family contract: visible KPI values and reachable workspace tabs.
                    if (local && profileIndex === 0) {
                        const presentation = await page.evaluate(mobile => {
                            const visible = node => node.getClientRects().length > 0;
                            const stats = [...document.querySelectorAll('[data-qa-region="stats"]')].filter(visible);
                            const tabs = [...document.querySelectorAll('[data-slot="tabs-list"][data-layout="workspace"]')].filter(visible);
                            const statsFit = stats.every(grid => {
                                const tiles = [...grid.querySelectorAll('[data-slot="stats-tile"]')].filter(visible);
                                const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
                                return (!mobile || tiles.length < 2 || columns === 2) && tiles.every(tile =>
                                    tile.scrollWidth <= tile.clientWidth + 1 &&
                                    [...tile.querySelectorAll('p')].every(p => p.scrollWidth <= p.clientWidth + 1));
                            });
                            const tabsFit = tabs.every(list => {
                                const bounds = list.getBoundingClientRect();
                                return [...list.querySelectorAll('[role="tab"]')].filter(visible).every(tab => {
                                    const b = tab.getBoundingClientRect();
                                    return b.left >= bounds.left - 1 && b.right <= bounds.right + 1 &&
                                        b.top >= bounds.top - 1 && b.bottom <= bounds.bottom + 1 &&
                                        tab.scrollWidth <= tab.clientWidth + 1;
                                });
                            });
                            return { stats: stats.length, tabs: tabs.length, statsFit, tabsFit };
                        }, viewport.name === 'mobile');
                        if (presentation.stats || presentation.tabs) {
                            const ok = presentation.statsFit && presentation.tabsFit;
                            if (!ok) {
                                a11yFailureCount += 1;
                                a11yFailedRoutes.add(route + '?presentation');
                                const finding = { profileIndex, route, state: 'workspace-presentation',
                                    viewport: viewport.name, theme, ...presentation };
                                if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                                process.stderr.write('CRM_WORKSPACE_LAYOUT_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                            }
                            profileResult.checks.push({ route, state: 'workspace-presentation', viewport: viewport.name,
                                theme, status: ok ? 'passed' : 'failed', ...presentation });
                        }
                    }
                    phase = 'automation-interaction';
                    // Real read-only interaction proof for the automation workspace.
                    // Do not submit, toggle, delete, duplicate or execute any workflow.
                    if (local && profileIndex === 0 && route === '/automations') {
                        const savedFlow = page.getByText('Fluxo Inativo de Demonstração', { exact: true }).first();
                        const draft = page.getByRole('textbox', { name: 'Descrever automação' });
                        const search = page.getByRole('textbox', { name: 'Buscar fluxos de trabalho' });
                        const filters = page.getByRole('group', { name: 'Filtrar fluxos por status' });
                        await draft.fill('Enviar e-mail de acompanhamento');
                        await savedFlow.waitFor({ state: 'visible' });
                        await draft.clear();
                        await search.fill('qa-sem-correspondencia-987');
                        await savedFlow.waitFor({ state: 'hidden' });
                        await search.clear();
                        await savedFlow.waitFor({ state: 'visible' });
                        await filters.getByRole('button', { name: 'Ativos', exact: true }).click();
                        await savedFlow.waitFor({ state: 'hidden' });
                        await filters.getByRole('button', { name: 'Pausados', exact: true }).click();
                        await savedFlow.waitFor({ state: 'visible' });
                        await filters.getByRole('button', { name: 'Todos', exact: true }).click();
                        const library = page.getByRole('region', { name: 'Biblioteca de receitas' });
                        if (await library.getByRole('button', { name: /^Usar modelo / }).count() !== 6) {
                            throw new Error('AUTOMATION_LIBRARY_INCOMPLETE');
                        }
                        await page.getByRole('link', { name: 'Ver modelos' }).click();
                        const fitsHorizontally = await library.evaluate(node => {
                            const bounds = node.getBoundingClientRect();
                            return node.scrollWidth <= node.clientWidth + 1 &&
                                [...node.querySelectorAll('button')].every(button => {
                                    const rect = button.getBoundingClientRect();
                                    return rect.width > 0 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
                                });
                        });
                        if (!fitsHorizontally) throw new Error('AUTOMATION_LIBRARY_HORIZONTAL_CLIPPING');
                        if (capture) await page.screenshot({
                            path: resolve(artifactDir, account.label + '-automations-library-' + viewport.name + '-' + theme + '.png'),
                            fullPage: true,
                        });
                        const recipe = library.getByRole('button', { name: 'Usar modelo Primeiro contato', exact: true });
                        await recipe.click();
                        const editor = page.getByRole('dialog', { name: 'Novo Fluxo de Trabalho' });
                        await editor.waitFor({ state: 'visible', timeout: 8000 });
                        if (await editor.getByRole('textbox', { name: 'Nome da automação' }).inputValue() !== 'Primeiro contato') {
                            throw new Error('AUTOMATION_RECIPE_PREFILL_FAILED');
                        }
                        for (let step = 1; step <= 3; step++) {
                            if (step > 1) await editor.getByRole('button', { name: 'Próximo', exact: true }).click();
                            if (step === 2 && await editor.getByRole('button', { name: /Oportunidade Criada/ }).getAttribute('aria-pressed') !== 'true') {
                                throw new Error('AUTOMATION_RECIPE_TRIGGER_LOST');
                            }
                            if (step === 3) {
                                if (await editor.getByRole('button', { name: 'Criar Tarefa', exact: true }).getAttribute('aria-pressed') !== 'true') {
                                    throw new Error('AUTOMATION_RECIPE_ACTION_LOST');
                                }
                                await editor.getByRole('button', { name: 'Adicionar ação', exact: true }).click();
                                await editor.getByRole('button', { name: 'Opções da ação 2' }).click();
                                const actionMenu = editor.getByRole('menu', { name: 'Opções da ação 2' });
                                await actionMenu.waitFor({state:'visible'});
                                await auditOpenRowMenu(page, actionMenu, source, capture, artifactDir, account.label+'-automation-action-menu-'+viewport.name+'-'+theme);
                                await editor.getByRole('button', { name: 'Opções da ação 2' }).press('Enter');
                                await actionMenu.getByRole('menuitem', { name: 'Remover ação 2' }).click();
                                await editor.getByRole('button', { name: 'Opções da ação 2' }).waitFor({state:'hidden'});
                            }
                            await page.waitForTimeout(300);
                            const fits = await editor.evaluate(node => {
                                const box = node.getBoundingClientRect();
                                const button = [...node.querySelectorAll('button')].at(-1)?.getBoundingClientRect();
                                return box.left >= -1 && box.right <= innerWidth + 1 &&
                                    box.top >= -1 && box.bottom <= innerHeight + 1 &&
                                    !!button && button.top >= box.top - 1 && button.bottom <= box.bottom + 1;
                            });
                            if (!fits) throw new Error('AUTOMATION_EDITOR_CLIPPING: step ' + step);
                            await assertAutomationDialogIsolation(page, editor);
                            const editorAxe = await runAxe(page, source);
                            const editorIssues = editorAxe.violationsCount + editorAxe.incompleteCount;
                            if (editorIssues) {
                                a11yFailureCount += 1;
                                a11yFailedRoutes.add('/automations?editor-step=' + step);
                                const finding = { profileIndex, route, state: 'automation-editor-' + step,
                                    viewport: viewport.name, theme, violations: editorAxe.violations, incomplete: editorAxe.incomplete };
                                if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                                    results.failures.push(finding);
                                    process.stderr.write('CRM_AUTOMATION_EDITOR_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                                }
                            }
                            if (capture) await page.screenshot({
                                path: resolve(artifactDir, account.label + '-automations-editor-step-' + step + '-' + viewport.name + '-' + theme + '.png'),
                                fullPage: true,
                            });
                            profileResult.checks.push({ route, state: 'automation-editor-' + step, viewport: viewport.name, theme,
                                status: editorIssues ? 'failed' : 'passed' });
                        }
                        await page.keyboard.press('Tab');
                        if (!await editor.evaluate(node => node.contains(document.activeElement))) {
                            throw new Error('AUTOMATION_EDITOR_FOCUS_LEAK');
                        }
                        await page.keyboard.press('Escape');
                        await editor.waitFor({ state: 'hidden', timeout: 8000 });
                        await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Usar modelo Primeiro contato');
                        await page.waitForFunction(() => !document.querySelector('[data-slot="crm-dashboard-shell"]')?.inert);
                        await savedFlow.waitFor({ state: 'visible' });
                        profileResult.checks.push({ route, state: 'automation-library-filter-cancel', viewport: viewport.name, theme, status: 'passed' });
                        // Confirm the persisted empty history of the legacy synthetic rule.
                        const historyButton = page.getByRole('button', { name: 'Ver execuções' }).first();
                        await historyButton.click();
                        const historyDialog = page.getByRole('dialog', { name: 'Execuções de automação' });
                        await historyDialog.waitFor({ state: 'visible', timeout: 8000 });
                        await historyDialog.getByText('Nenhuma execução registrada.', { exact: true }).waitFor({ state: 'visible' });
                        if (await historyDialog.getByText(/cliente@email\.com|TIMEOUT|Configurar Notificações de Erro/).count()) {
                            throw new Error('AUTOMATION_HISTORY_CONTAINS_SIMULATED_EVENTS');
                        }
                        await page.waitForTimeout(350);
                        const historyFits = await historyDialog.evaluate(node => {
                            const bounds = node.getBoundingClientRect();
                            return bounds.left >= 8 && bounds.right <= innerWidth - 8 &&
                                bounds.top >= -1 && bounds.bottom <= innerHeight + 1 &&
                                node.scrollWidth <= node.clientWidth + 1;
                        });
                        if (!historyFits) throw new Error('AUTOMATION_HISTORY_DIALOG_CLIPPING');
                        await assertAutomationDialogIsolation(page, historyDialog);
                        const historyAxe = await runAxe(page, source);
                        const historyIssues = historyAxe.violationsCount + historyAxe.incompleteCount;
                        if (historyIssues) {
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add('/automations?history');
                            const finding = { profileIndex, route, state: 'automation-history',
                                viewport: viewport.name, theme, violations: historyAxe.violations, incomplete: historyAxe.incomplete };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                                results.failures.push(finding);
                                process.stderr.write('CRM_AUTOMATION_HISTORY_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                            }
                        }
                        if (capture) await page.screenshot({
                            path: resolve(artifactDir, account.label + '-automations-history-' + viewport.name + '-' + theme + '.png'),
                            fullPage: true,
                        });
                        await page.keyboard.press('Escape');
                        await historyDialog.waitFor({ state: 'hidden', timeout: 8000 });
                        await page.waitForFunction(() => document.activeElement?.textContent?.includes('Ver execuções'));
                        await page.waitForFunction(() => !document.querySelector('[data-slot="crm-dashboard-shell"]')?.inert);
                        profileResult.checks.push({ route, state: 'automation-history', viewport: viewport.name, theme,
                            status: historyIssues ? 'failed' : 'passed' });
                    }
                    phase = 'global-search';
                    // Verify that the actual global search control is an action,
                    // not a fake input. No search is submitted or data changed here.
                    if (local && profileIndex === 0 && route === '/dashboard') {
                        await page.getByRole('button', { name: 'Buscar no CRM' }).first().click();
                        const commandDialog = page.getByRole('dialog', { name: 'Pesquisa e comandos do CRM' });
                        await commandDialog.waitFor({ state: 'visible', timeout: 8_000 });
                        // Radix takes 200ms to enter. Test the settled visual,
                        // with the real background focus trap active.
                        await page.waitForTimeout(450);
                        const commandAxe = await runAxe(page, source);
                        const commandIssues = commandAxe.violationsCount + commandAxe.incompleteCount;
                        if (commandIssues) {
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add('/dashboard?global-search');
                            const finding = {
                                profileIndex, route: '/dashboard', state: 'global-search',
                                viewport: viewport.name, theme,
                                violations: commandAxe.violations, incomplete: commandAxe.incomplete,
                            };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                                results.failures.push(finding);
                                process.stderr.write('CRM_B4_COMMAND_DIALOG_DIAGNOSTIC=' +
                                    JSON.stringify(finding) + '\n');
                            }
                        }
                        if (capture) {
                            await page.screenshot({
                                path: resolve(artifactDir,
                                    `${account.label}-dashboard-command-search-${viewport.name}-${theme}.png`),
                                fullPage: true,
                            });
                        }
                        await page.keyboard.press('Escape');
                        await commandDialog.waitFor({ state: 'hidden', timeout: 7_000 });
                        // The global Ctrl+K shortcut must reopen the same control.
                        await page.keyboard.press('Control+k');
                        await commandDialog.waitFor({ state: 'visible', timeout: 7_000 });
                        await page.keyboard.press('Escape');
                        await commandDialog.waitFor({ state: 'hidden', timeout: 7_000 });
                        profileResult.checks.push({
                            route, state: 'global-search', viewport: viewport.name, theme,
                            status: commandIssues ? 'failed' : 'passed',
                        });
                    }
                    // The actual Dashboard header mounts the Assistente CRM drawer.
                    // Exercise open/close and axe in the real isolated CRM without
                    // submitting prompts or calling any external AI provider.
                    if (local && profileIndex === 0 && route === '/dashboard') {
                        await page.getByRole('button', { name: 'Assistente CRM' }).first().click();
                        const assistantDialog = page.getByRole('dialog', { name: 'Assistente CRM' });
                        await assistantDialog.waitFor({ state: 'visible', timeout: 8_000 });
                        await assistantDialog.getByRole('heading',{name:'Indicadores reais',exact:true}).waitFor({state:'visible'});
                        const assistantAxe = await runAxe(page, source);
                        const assistantIssues = assistantAxe.violationsCount + assistantAxe.incompleteCount;
                        if (assistantIssues) {
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add('/dashboard?assistant');
                            const finding = {
                                profileIndex, route: '/dashboard', state: 'ai-drawer',
                                viewport: viewport.name, theme,
                                violations: assistantAxe.violations, incomplete: assistantAxe.incomplete,
                            };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                                results.failures.push(finding);
                                process.stderr.write('CRM_B4_ASSISTANT_DRAWER_DIAGNOSTIC=' +
                                    JSON.stringify(finding) + '\n');
                            }
                        }
                        if (capture) {
                            await page.screenshot({
                                path: resolve(artifactDir,
                                    `${account.label}-dashboard-ai-drawer-${viewport.name}-${theme}.png`),
                                fullPage: true,
                            });
                        }
                        // Escape must dismiss and restore focus to the opener.
                        await page.keyboard.press('Escape');
                        await assistantDialog.waitFor({ state: 'hidden', timeout: 7_000 });
                        const focusRestored = await page.evaluate(() =>
                            document.activeElement?.getAttribute('title') === 'Assistente CRM');
                        if (!focusRestored) {
                            throw new Error('AI_DRAWER_FOCUS_RESTORE_FAILED: trigger did not regain focus.');
                        }
                        await page.getByRole('button', { name: 'Assistente CRM' }).first().click();
                        await assistantDialog.waitFor({ state: 'visible', timeout: 7_000 });
                        await page.getByRole('button', { name: 'Fechar Assistente CRM' }).click();
                        await assistantDialog.waitFor({ state: 'hidden', timeout: 7_000 });
                        profileResult.checks.push({
                            route, state: 'ai-drawer', viewport: viewport.name, theme,
                            status: assistantIssues ? 'failed' : 'passed',
                        });
                    }
                    phase = 'directory-interaction';
                    // Read-only authenticated directory UX. No AI request, export or writes.
                    if (local && profileIndex === 0 && ['/leads', '/contacts', '/customers', '/products'].includes(route)) {
                        const spec = {
                            '/leads': { search: 'Buscar leads', term: 'Prospecto', reset: 'Limpar filtros de leads', table: 'Leads' },
                            '/contacts': { search: 'Buscar contatos', term: 'aurora@example.invalid', reset: 'Limpar filtros de contatos', table: 'Contatos' },
                            '/customers': { search: 'Buscar empresas', term: 'Aurora', reset: 'Limpar filtros de empresas', table: 'Empresas' },
                            '/products': { search: 'Buscar produtos', term: 'QA-SRV-001', reset: 'Limpar filtros de produtos', table: 'Produtos' },
                        }[route];
                        const search = page.getByRole('textbox', { name: spec.search, exact: true });
                        const waitCount = expected => page.waitForFunction(value =>
                            document.querySelector('[data-qa-region="directory-results"] [role="status"]')?.textContent?.trim() === value, expected);
                        const summary = page.locator('[data-qa-region="stats"]').first();
                        if (await summary.locator('[data-slot="stats-tile"]').count() !== 4) throw new Error('CRM_DIRECTORY_SUMMARY_MISSING: ' + route);
                        const summaryLayout = await summary.evaluate(node => {
                            const tiles = [...node.querySelectorAll('[data-slot="stats-tile"]')];
                            return { columns: getComputedStyle(node).gridTemplateColumns.split(' ').length,
                                noOverflow: tiles.every(tile => tile.scrollWidth <= tile.clientWidth + 1) };
                        });
                        if (await summary.getAttribute('data-density') !== 'directory' || !summaryLayout.noOverflow || (viewport.name === 'mobile' && summaryLayout.columns !== 2)) {
                            throw new Error('CRM_DIRECTORY_SUMMARY_CLIPPING: ' + route);
                        }
                        await waitCount('2 de 2 registros');
                        const defaultList = page.getByRole('button', { name: 'Visualização em lista', exact: true });
                        if (await defaultList.getAttribute('aria-pressed') !== 'true') throw new Error('CRM_DIRECTORY_DEFAULT_LIST');
                        await page.getByRole('button', { name: 'Visualização em cards', exact: true }).click();
                        if (await defaultList.getAttribute('aria-pressed') !== 'false') throw new Error('CRM_DIRECTORY_CARD_SWITCH');
                        await assertDirectoryCardGrid(page, 2);
                        if (capture) await page.screenshot({ path: resolve(artifactDir, account.label + '-' + route.slice(1) + '-cards-' + viewport.name + '-' + theme + '.png'), fullPage: true });
                        await search.fill(spec.term);
                        await waitCount('1 de 2 registros');
                        await assertDirectoryCardGrid(page, 1);
                        const cardMenuTrigger=page.locator('[data-slot="directory-card-grid"]').getByRole('button',{name:/^Ações d[oa] /});
                        const cardMenuLabel=await cardMenuTrigger.getAttribute('aria-label');
                        await cardMenuTrigger.focus();await cardMenuTrigger.press('Enter');
                        const cardMenu=page.getByRole('menu',{name:cardMenuLabel,exact:true});
                        await cardMenu.waitFor({state:'visible'});
                        await page.waitForTimeout(250);
                        await auditOpenRowMenu(page, cardMenu, source, capture, artifactDir, account.label+'-'+route.slice(1)+'-card-menu-'+viewport.name+'-'+theme);
                        profileResult.checks.push({route,state:'directory-card-menu',viewport:viewport.name,theme,status:'passed'});
                        const toggle = page.getByRole('button', { name: 'Visualização em lista', exact: true });
                        await toggle.click();
                        const table = page.getByRole('table', { name: spec.table, exact: true });
                        await table.waitFor({ state: 'visible' });
                        if (await table.getByRole('row').count() !== 2 || await toggle.getAttribute('aria-pressed') !== 'true') {
                            throw new Error('CRM_DIRECTORY_VIEW_LOST_FILTER: ' + route);
                        }
                        const frame = page.locator('[data-qa-region="directory-table"]');
                        const frameFits = await frame.evaluate(node => {
                            const b = node.getBoundingClientRect();
                            return b.left >= -1 && b.right <= innerWidth + 1 &&
                                getComputedStyle(node).overflowX === 'auto' &&
                                node.querySelectorAll('th[scope="col"]').length >= 5;
                        });
                        if (!frameFits) throw new Error('CRM_DIRECTORY_TABLE_CLIPPING: ' + route);
                        await assertDirectoryRecordLayout(frame, viewport.name === 'mobile');
                        await page.waitForTimeout(250);
                        const listAxe = await runAxe(page, source);
                        const listIssues = listAxe.violationsCount + listAxe.incompleteCount;
                        if (listIssues) {
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add(route + '?list');
                            const finding = { profileIndex, route, state: 'directory-list', viewport: viewport.name, theme,
                                violations: listAxe.violations, incomplete: listAxe.incomplete };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                                results.failures.push(finding);
                                process.stderr.write('CRM_DIRECTORY_LIST_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                            }
                        }
                        if (capture) await page.screenshot({
                            path: resolve(artifactDir, account.label + '-' + route.slice(1) + '-filtered-list-' + viewport.name + '-' + theme + '.png'),
                            fullPage: true,
                        });
                        if (route === '/customers' && !(await page.getByRole('button', { name: 'Exportação CSV indisponível' }).isDisabled())) {
                            throw new Error('CRM_DIRECTORY_UNAVAILABLE_CSV_MISREPRESENTED');
                        }
                        if (route === '/customers') {
                            phase = 'account-detail';
                            await assertAccountDetails(page,source,capture,artifactDir,account.label+'-account-detail-'+viewport.name+'-'+theme);
                            profileResult.checks.push({route,state:'account-detail',viewport:viewport.name,theme,status:'passed'});
                        }
                        phase = 'directory-interaction';
                        const opener = table.getByRole('button', { name: /^Ações d[oa] / }).first();
                        const openerLabel = await opener.getAttribute('aria-label');
                        await opener.focus(); await opener.press('Enter');
                        const menu = page.getByRole('menu', { name: openerLabel, exact: true });
                        await menu.waitFor({state:'visible'});
                        const expectedActions = {'/leads':4,'/contacts':2,'/customers':3,'/products':3}[route];
                        if (await menu.getByRole('menuitem').count() !== expectedActions) throw Error('CRM_ROW_MENU_ACTIONS');
                        await page.waitForTimeout(250);
                        await auditOpenRowMenu(page, menu, source, capture, artifactDir, account.label+'-'+route.slice(1)+'-row-menu-'+viewport.name+'-'+theme);
                        await assertDirectoryRecordLayout(frame, viewport.name === 'mobile');
                        if (capture && viewport.name === 'mobile') await page.screenshot({path:resolve(artifactDir,account.label+'-'+route.slice(1)+'-row-menu-restored-'+viewport.name+'-'+theme+'.png')});
                        profileResult.checks.push({route,state:'directory-row-menu',viewport:viewport.name,theme,status:'passed'});
                        if (route === '/leads') {
                            await opener.press('Enter');
                            await menu.getByRole('menuitem',{name:/^Pesquisar empresa do lead /}).click();
                            const research = page.getByRole('dialog', { name: 'Pesquisa comercial' });
                            await research.waitFor({ state: 'visible', timeout: 8000 });
                            await research.getByText(/Nenhum dado é gravado no lead/).waitFor({ state: 'visible' });
                            await page.waitForTimeout(350);
                            await assertAutomationDialogIsolation(page, research);
                            const researchAxe = await runAxe(page, source);
                            const issues = researchAxe.violationsCount + researchAxe.incompleteCount;
                            if (issues) {
                                a11yFailureCount += 1;
                                a11yFailedRoutes.add(route + '?research');
                                const finding = { profileIndex, route, state: 'lead-research', viewport: viewport.name, theme,
                                    violations: researchAxe.violations, incomplete: researchAxe.incomplete };
                                if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                                    results.failures.push(finding);
                                    process.stderr.write('CRM_DIRECTORY_RESEARCH_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                                }
                            }
                            if (capture) await page.screenshot({
                                path: resolve(artifactDir, account.label + '-leads-research-' + viewport.name + '-' + theme + '.png'),
                                fullPage: true,
                            });
                            await page.keyboard.press('Escape');
                            await research.waitFor({ state: 'hidden', timeout: 8000 });
                            await page.waitForFunction(label => document.activeElement?.getAttribute('aria-label') === label &&
                                !document.querySelector('[data-slot="crm-dashboard-shell"]')?.inert, openerLabel);
                            profileResult.checks.push({ route, state: 'lead-research', viewport: viewport.name, theme,
                                status: issues ? 'failed' : 'passed' });
                        }
                        await search.fill('qa-no-matching-directory-record-728');
                        await waitCount('0 de 2 registros');
                        await table.waitFor({ state: 'hidden' });
                        await page.getByRole('button', { name: spec.reset, exact: true }).click();
                        await waitCount('2 de 2 registros');
                        await page.getByRole('button', { name: 'Visualização em cards', exact: true }).click();
                        profileResult.checks.push({ route, state: 'directory-filter-view', viewport: viewport.name, theme,
                            status: listIssues ? 'failed' : 'passed' });
                    }
                    phase = 'directory-dialog';
                    // Exercise real migrated lead/contact/customer creation dialogs
                    // without submitting or changing the synthetic QA database.
                    // A static source test cannot see focus, scrollbar clipping
                    // or color contrast inside an actual Radix modal.
                    if (local && profileIndex === 0 && [
                        '/customers', '/contacts', '/leads', '/products',
                    ].includes(route)) {
                        const createLabel = {
                            '/customers': 'Novo Cadastro',
                            '/contacts': 'Novo Contato',
                            '/leads': 'Novo Lead',
                            '/products': 'Novo Produto',
                        }[route];
                        await page.getByRole('button', { name: createLabel, exact: true }).first().click();
                        const formDialog = page.getByRole('dialog').first();
                        await formDialog.waitFor({ state: 'visible', timeout: 8_000 });
                        // Measure settled styling after Radix's 200ms open animation.
                        // Do not suppress any real axe failure or incomplete check.
                        await page.waitForTimeout(450);
                        const dialogLayout = await formDialog.evaluate(node => {
                            const box = node.getBoundingClientRect();
                            return box.width > 0 && box.height > 0 &&
                                box.left >= -1 && box.right <= window.innerWidth + 1;
                        });
                        const submitLabel = {
                            '/customers': 'Cadastrar Empresa',
                            '/contacts': 'Cadastrar Contato',
                            '/leads': 'Cadastrar Lead',
                            '/products': 'Criar Produto',
                        }[route];
                        const submitVisible = await formDialog.getByRole('button', { name: submitLabel })
                            .evaluate(button => {
                                const box = button.getBoundingClientRect();
                                const dialog = button.closest('[role="dialog"]');
                                const frame = dialog?.getBoundingClientRect();
                                return !!frame && box.width > 0 && box.height > 0 &&
                                    box.left >= frame.left - 1 && box.right <= frame.right + 1 &&
                                    box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1 &&
                                    box.bottom <= window.innerHeight + 1;
                            });
                        const composition = await assertFormDialogComposition(formDialog);
                        const modalAudit = await runAxe(page, source);
                        const modalIssues = modalAudit.violationsCount + modalAudit.incompleteCount;
                        if (!dialogLayout || !submitVisible || !composition || modalIssues) {
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add(route + '?create');
                            const finding = {
                                profileIndex, route, state: 'create-dialog',
                                viewport: viewport.name, theme, dialogFitsViewport: dialogLayout,
                                submitActionVisible: submitVisible, sharedComposition: composition,
                                violations: modalAudit.violations, incomplete: modalAudit.incomplete,
                            };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) {
                                results.failures.push(finding);
                                process.stderr.write('CRM_B4_CREATE_DIALOG_DIAGNOSTIC=' +
                                    JSON.stringify(finding) + '\n');
                            }
                        }
                        if (capture) {
                            await page.screenshot({
                                path: resolve(artifactDir,
                                    `${account.label}-${route.slice(1)}-create-${viewport.name}-${theme}.png`),
                                fullPage: true,
                            });
                        }
                        await page.keyboard.press('Escape');
                        await formDialog.waitFor({ state: 'hidden', timeout: 7_000 });
                        profileResult.checks.push({
                            route, state: 'create-dialog', viewport: viewport.name, theme,
                            status: dialogLayout && submitVisible && composition && !modalIssues ? 'passed' : 'failed',
                        });
                    }
                    // Source-level component tests cannot certify the four Goals
                    // tabs or the Recharts theme colors. Exercise actual UI
                    // transitions with local synthetic data on the SAME SHA.
                    phase = 'goals-interaction';
                    if (local && profileIndex === 0 && route === '/goals') {
                        const states = await assertGoalsFamilyStates(
                            page, source, capture, artifactDir,
                            `${account.label}-goals-family-${viewport.name}-${theme}`,
                        );
                        profileResult.checks.push({
                            route: '/goals', state: 'goals-family-sections',
                            viewport: viewport.name, theme, checkedStates: states, status: 'passed',
                        });
                    }

                    phase = 'pipeline-list-proposals';
                    // Read-only Pipeline list and proposal section, with actual seeded deal.
                    if (local && profileIndex === 0 && route === '/pipeline') {
                        const search = page.getByRole('textbox', { name: 'Buscar oportunidades', exact: true });
                        await search.fill('Servidores');
                        await page.getByRole('button', { name: 'Visualização em lista', exact: true }).click();
                        const table = page.getByRole('table', { name: 'Oportunidades', exact: true });
                        const opener = table.getByRole('button', { name: 'Ações da oportunidade Oportunidade Fictícia Servidores', exact: true });
                        await opener.waitFor({ state: 'visible', timeout: 10000 });
                        if (await table.getByRole('row').count() !== 2) throw new Error('CRM_PIPELINE_LIST_FILTER_FAILED');
                        const listAudit = await runAxe(page, source);
                        const listIssues = listAudit.incompleteCount + listAudit.violationsCount;
                        if (capture) await page.screenshot({
                            path: resolve(artifactDir, account.label + '-pipeline-list-' + viewport.name + '-' + theme + '.png'), fullPage: true,
                        });
                        await opener.click();
                        await page.getByRole('menuitem',{name:'Abrir oportunidade Oportunidade Fictícia Servidores',exact:true}).click();
                        const dialog = page.getByRole('dialog');
                        await dialog.waitFor({ state: 'visible', timeout: 10000 });
                        await assertOpportunityPlacement(page, dialog);
                        await dialog.getByRole('tab', { name: 'Propostas', exact: true }).click();
                        await dialog.getByRole('button', { name: 'Abrir proposta Proposta Fictícia Aurora', exact: true }).waitFor({ state: 'visible', timeout: 12000 });
                        await dialog.getByRole('button', { name: /^Rascunhos/ }).click();
                        await dialog.getByRole('button', { name: 'Abrir proposta Proposta Fictícia Aurora', exact: true }).waitFor({ state: 'visible' });
                        const nestedLabel = 'Ações da proposta Proposta Fictícia Aurora';
                        const nestedTrigger = dialog.getByRole('button',{name:nestedLabel,exact:true});
                        await nestedTrigger.focus();
                        await nestedTrigger.press('Enter');
                        const nestedMenu = dialog.getByRole('menu',{name:nestedLabel,exact:true});
                        await nestedMenu.waitFor({state:'visible',timeout:8000});
                        await nestedMenu.getByRole('menuitem',{name:'Abrir proposta',exact:true}).waitFor({state:'visible'});
                        await page.waitForTimeout(250);
                        const nestedFits=await nestedMenu.evaluate(node=>{
                            const bounds=node.getBoundingClientRect();
                            const dialog=node.closest('[role="dialog"]');
                            const outer=dialog?.getBoundingClientRect();
                            const active=document.activeElement;
                            return !!outer && bounds.width>0 && bounds.height>0 && bounds.left>=Math.max(0,outer.left)-1 && bounds.right<=Math.min(innerWidth,outer.right)+1 && bounds.top>=Math.max(0,outer.top)-1 && bounds.bottom<=Math.min(innerHeight,outer.bottom)+1 && !!active && node.contains(active);
                        });
                        await auditOpenRowMenu(page, nestedMenu, source, capture, artifactDir, account.label+'-nested-proposal-menu-'+viewport.name+'-'+theme);
                        if (!nestedFits) throw Error('CRM_NESTED_ROW_MENU_LAYOUT_FOCUS');
                        await dialog.waitFor({state:'visible'});
                        profileResult.checks.push({route,state:'nested-proposal-row-menu',viewport:viewport.name,theme,status:'passed'});
                        await page.waitForTimeout(350);
                        const proposalsAudit = await runAxe(page, source);
                        const proposalsIssues = proposalsAudit.incompleteCount + proposalsAudit.violationsCount;
                        if (capture) await page.screenshot({
                            path: resolve(artifactDir, account.label + '-pipeline-proposals-' + viewport.name + '-' + theme + '.png'), fullPage: true,
                        });
                        for (const [state, audit, issues] of [['pipeline-list', listAudit, listIssues], ['pipeline-proposals', proposalsAudit, proposalsIssues]]) {
                            if (issues) {
                                a11yFailureCount += 1;
                                a11yFailedRoutes.add(route + '?' + state);
                                const finding = { profileIndex, route, state, viewport: viewport.name, theme, violations: audit.violations, incomplete: audit.incomplete };
                                if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                                process.stderr.write('CRM_WORKSPACE_INTERACTION_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                            }
                            profileResult.checks.push({ route, state, viewport: viewport.name, theme, status: issues ? 'failed' : 'passed' });
                        }
                        await assertOpportunityDialogKeyboard(page, opener);
                        await page.getByRole('button', { name: 'Limpar filtros de oportunidades', exact: true }).click();
                        await page.getByRole('button', { name: 'Visualização em quadro', exact: true }).click();
                    }
                    phase = 'opportunity-detail';
                    // The board screenshot alone cannot prove the focused opportunity
                    // inspector. Capture one read-only drawer state from the synthetic
                    // admin fixture without changing stage, products, or any deal data.
                    if (capture && local && profileIndex === 0 && route === '/pipeline') {
                        // Verify compiled Tailwind stage role classes match central CSS tokens.
                        const stageTokensRendered = await page.evaluate(() => {
                            const columns = Array.from(document.querySelectorAll('[data-qa-stage]'));
                            if (columns.length !== 5) return false;
                            return columns.every(column => {
                                const stage = column.getAttribute('data-qa-stage');
                                if (!['qualification', 'proposal', 'negotiation', 'won', 'lost'].includes(stage)) return false;
                                const dot = column.querySelector('[data-qa-stage-dot]');
                                if (!dot) return false;
                                const sample = document.createElement('span');
                                sample.style.backgroundColor = 'var(--stage-' + stage + ')';
                                document.body.appendChild(sample);
                                const expected = getComputedStyle(sample).backgroundColor;
                                sample.remove();
                                return expected !== 'rgba(0, 0, 0, 0)' &&
                                    getComputedStyle(dot).backgroundColor === expected;
                            });
                        });
                        if (!stageTokensRendered) throw new Error('COMMERCIAL_STAGE_TOKEN_RENDERING_FAILED');
                        if (viewport.name === 'desktop') {
                            const allStageHeadersVisible = await page.getByRole('region', { name: 'Quadro de oportunidades' }).evaluate(board => {
                                const bounds = board.getBoundingClientRect();
                                const headers = [...board.querySelectorAll('[data-qa-stage] > header')];
                                return headers.length === 5 && headers.every(header => {
                                    const b = header.getBoundingClientRect();
                                    return b.left >= bounds.left - 1 && b.right <= bounds.right + 1;
                                });
                            });
                            if (!allStageHeadersVisible) throw new Error('CRM_KANBAN_STAGE_HEADERS_CLIPPED');
                        }
                        const openDetails = page.getByRole('button', { name: /Abrir detalhes da oportunidade/i }).first();
                        await openDetails.click();
                        const dialog = page.getByRole('dialog');
                        await dialog.waitFor({ state: 'visible', timeout: 12_000 });
                        await assertOpportunityPlacement(page, dialog);
                        await assertSharedDetailShell(dialog,'inspector');
                        await assertLayout(page);
                        // Regression for the clipped title/company/actions seen in
                        // the real 96d8253c mobile and desktop QA screenshots.
                        const headerClipped = await dialog.evaluate(node => {
                            const header = node.querySelector('[data-qa-region="deal-header"]');
                            if (!header) return true;
                            const bottom = header.getBoundingClientRect().bottom;
                            return Array.from(header.children).some(child => (
                                child.getBoundingClientRect().bottom > bottom + 1
                            ));
                        });
                        if (headerClipped) throw new Error('Opportunity header content is clipped or obscured.');
                        const detailAxe = await runAxe(page, source);
                        const detailIssues = detailAxe.incompleteCount + detailAxe.violationsCount;
                        if (detailIssues) {
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add('/pipeline?detail');
                            const finding = {
                                profileIndex, route: '/pipeline', state: 'deal-detail', viewport: viewport.name, theme,
                                incompleteCount: detailAxe.incompleteCount,
                                violationsCount: detailAxe.violationsCount,
                                incomplete: detailAxe.incomplete,
                                violations: detailAxe.violations,
                            };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                            process.stderr.write('CRM_B4_A11Y_DIAGNOSTIC=' + JSON.stringify({
                                ...finding,
                                incomplete: finding.incomplete.map((rule) => ({ ...rule, samples: rule.samples.slice(0, 4) })),
                                violations: finding.violations.map((rule) => ({ ...rule, samples: rule.samples.slice(0, 4) })),
                            }) + '\n');
                        }
                        const detailScreenshotName = `${account.label}-pipeline-deal-detail-${viewport.name}-${theme}.png`;
                        await page.screenshot({ path: resolve(artifactDir, detailScreenshotName), fullPage: true });
                        let sectionNavigationStatus = 'passed';
                        try {
                            await assertOpportunitySections(page, dialog, capture, artifactDir,
                                `${account.label}-pipeline-deal-detail-${viewport.name}-${theme}`, source);
                        } catch (error) {
                            sectionNavigationStatus = 'failed';
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add('/pipeline?detail:sections');
                            const finding = {
                                profileIndex, route: '/pipeline', state: 'deal-detail-sections',
                                viewport: viewport.name, theme, sectionNavigation: 'failed', code: safeRouteAssertionCode(error),
                            };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                            process.stderr.write('CRM_B4_SECTION_NAV_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                        }
                        profileResult.checks.push({
                            route: '/pipeline', state: 'deal-detail-sections',
                            viewport: viewport.name, theme, sectionNavigation: sectionNavigationStatus,
                        });
                        // Record keyboard failures separately, keeping the rest of
                        // the 4-profile / 22-route synthetic matrix auditable.
                        let keyboardStatus = 'passed';
                        try {
                            await assertOpportunityDialogKeyboard(page, openDetails);
                        } catch {
                            keyboardStatus = 'failed';
                            a11yFailureCount += 1;
                            a11yFailedRoutes.add('/pipeline?detail:keyboard');
                            const finding = {
                                profileIndex, route: '/pipeline', state: 'deal-detail',
                                viewport: viewport.name, theme, keyboardFocus: 'failed',
                            };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                            process.stderr.write('CRM_B4_KEYBOARD_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                        }
                        profileResult.checks.push({ route: '/pipeline', state: 'deal-detail', viewport: viewport.name, theme, axeStatus: detailIssues ? 'failed' : 'passed', keyboardIsolation: keyboardStatus });
                    }
                    } catch (error) {
                        if (!local) throw error;
                        routeCaseFailureCount += 1;
                        // Record only allowlisted assertion codes or the exception
                        // category. Never include raw selector text, URLs, or data.
                        const code = safeRouteAssertionCode(error);
                        const finding = { profileIndex, route, viewport: viewport.name, theme,
                            state: 'route-case-failure', phase, code, status: 'failed',
                            ...(code === 'CRM_OPERATIONAL_TYPOGRAPHY' && Array.isArray(error.typographyDiagnostics) ? { typography: error.typographyDiagnostics } : {}) };
                        if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                        profileResult.checks.push(finding);
                        process.stderr.write('CRM_ROUTE_CASE_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                        if (capture && authenticatedDocument && !page.isClosed()) {
                            try {
                                await page.screenshot({
                                    path: resolve(artifactDir, account.label + '-' + route.slice(1).replaceAll('/', '-') +
                                        '-failed-' + viewport.name + '-' + theme + '.png'), fullPage: true, timeout: 5000,
                                });
                            } catch { /* Evidence capture must not suppress the failed case. */ }
                        }
                    }
                }
            }
        }
        // The previous proof covered only 390px and 1440px. Audit every
        // administrator route at the intermediate breakpoint in both themes.
        if (local && profileIndex === 0) {
            await page.setViewportSize({ width: 768, height: 1024 });
            for (const route of account.routes) {
                for (const theme of ['light', 'dark']) {
                    let phase = 'tablet-navigation';
                    try {
                        const response = await page.goto(routeUrl(baseUrl, route), { waitUntil: 'networkidle' });
                        if (!response?.ok() || page.url().includes('/login')) throw new Error('CRM_FINAL_TABLET_ROUTE');
                        await setTheme(page, theme, false);
                        phase = 'tablet-layout';
                        await assertLayout(page);
                        phase = 'tablet-rendered-typography';
                        const typography = await assertRenderedTypography(page);
                        phase = 'tablet-token-coverage';
                        const tokens = await assertWorkspaceTokenCoverage(page);
                        profileResult.checks.push({ route, viewport: 'tablet', theme, state: 'rendered-typography', typography, status: 'passed' });
                        phase = 'tablet-keyboard-focus';
                        await assertKeyboardFocus(page);
                        if (route === '/pipeline') {
                            phase = 'tablet-kanban-layout';
                            const stagesFit = await page.evaluate(() => {
                                const stages = [...document.querySelectorAll('[data-qa-stage]')];
                                return stages.length === 5 && stages.every(stage => {
                                    const bounds = stage.getBoundingClientRect();
                                    const header = stage.querySelector('header');
                                    return !!header && bounds.left >= -1 && bounds.right <= innerWidth + 1 &&
                                        header.scrollWidth <= header.clientWidth + 1;
                                });
                            });
                            if (!stagesFit) throw new Error('CRM_FINAL_TABLET_KANBAN_CLIPPED');
                        }
                        if (route === '/service-desk') {
                            phase = 'tablet-service-desk-create';
                            const dialogAudit=await assertServiceDeskCreateDialog(page,source,capture,artifactDir,
                                account.label+'-service-desk-create-tablet-'+theme+'.png');
                            const dialogIssues=dialogAudit.violationsCount+dialogAudit.incompleteCount;
                            if(dialogIssues){
                                a11yFailureCount++;
                                a11yFailedRoutes.add('/service-desk?create');
                                const finding={profileIndex,route,state:'service-desk-create',viewport:'tablet',theme,
                                    violations:dialogAudit.violations,incomplete:dialogAudit.incomplete};
                                if(results.failures.length<MAX_A11Y_DIAGNOSTICS)results.failures.push(finding);
                                process.stderr.write('CRM_SD_CREATE_AXE_DETAIL='+JSON.stringify(finding)+'\n');
                            }
                            profileResult.checks.push({route,state:'service-desk-create',viewport:'tablet',theme,status:dialogIssues?'failed':'passed'});
                        }
                        phase = 'tablet-axe';
                        const audit = await runAxe(page, source);
                        if (capture) await page.screenshot({ path: resolve(artifactDir,
                            account.label + '-' + route.slice(1).replaceAll('/', '-') + '-tablet-' + theme + '.png'), fullPage: true });
                        if (audit.violationsCount + audit.incompleteCount) {
                            const finding = { profileIndex, route, viewport: 'tablet', theme,
                                state: 'tablet-axe-detail', violations: audit.violations,
                                incomplete: audit.incomplete };
                            if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                            process.stderr.write('CRM_FINAL_TABLET_AXE_DETAIL=' + JSON.stringify(finding) + '\n');
                            throw new Error('CRM_FINAL_TABLET_AXE_FINDINGS');
                        }
                        phase = 'tablet-workspace-composition';
                        await assertWorkspaceComposition(page, route);
                        phase = 'tablet-shared-filter-composition';
                        await assertSharedFilterComposition(page, route);
                        if(['/settings','/integrations'].includes(route)){
                            phase='tablet-administrative-composition';
                            await assertAdministrativeComposition(page,route,source,capture,artifactDir,account.label+'-'+route.slice(1)+'-tablet-'+theme);
                            profileResult.checks.push({route,state:'administrative-composition',viewport:'tablet',theme,status:'passed'});
                        }
                        if (['/leads','/customers','/contacts','/products'].includes(route)) {
                            phase = 'tablet-directory-cards';
                            await page.getByRole('button', {name:'Visualização em cards', exact:true}).click();
                            await assertDirectoryCardGrid(page, 2);
                            if(capture) await page.screenshot({path:resolve(artifactDir,account.label+'-'+route.slice(1)+'-cards-tablet-'+theme+'.png'),fullPage:true});
                            await page.getByRole('button', {name:'Visualização em lista', exact:true}).click();
                        }
                        if (route === '/customers') {
                            phase = 'tablet-account-detail';
                            await assertAccountDetails(page,source,capture,artifactDir,account.label+'-account-detail-tablet-'+theme);
                            profileResult.checks.push({route,state:'account-detail',viewport:'tablet',theme,status:'passed'});
                        }
                        if (['/leads','/customers','/contacts','/products'].includes(route)) {
                            phase = 'tablet-form-composition';
                            const createLabel = {'/leads':'Novo Lead','/customers':'Novo Cadastro','/contacts':'Novo Contato','/products':'Novo Produto'}[route];
                            await page.getByRole('button', {name:createLabel, exact:true}).first().click();
                            const formDialog = page.getByRole('dialog').first();
                            await formDialog.waitFor({state:'visible',timeout:8000});
                            await page.waitForTimeout(450);
                            const composition = await assertFormDialogComposition(formDialog);
                            const modalAudit = await runAxe(page, source);
                            if(capture) await page.screenshot({path:resolve(artifactDir,account.label+'-'+route.slice(1)+'-create-tablet-'+theme+'.png'),fullPage:true});
                            await page.keyboard.press('Escape');
                            await formDialog.waitFor({state:'hidden',timeout:7000});
                            if(!composition || modalAudit.violationsCount + modalAudit.incompleteCount) {
                                process.stderr.write('CRM_FORM_COMPOSITION_DIAGNOSTIC='+JSON.stringify({route,theme,viewport:'tablet',composition,violations:modalAudit.violations,incomplete:modalAudit.incomplete})+'\n');
                                throw new Error('CRM_TABLET_FORM_COMPOSITION_FAILED');
                            }
                            profileResult.checks.push({route,state:'create-dialog',viewport:'tablet',theme,status:'passed'});
                        }
                        if (route === '/dashboard') {
                            await assertDashboardDragHandles(page, 'tablet');
                            await assertDashboardVisualHierarchy(page);
                            phase = 'tablet-menu-keyboard';
                            await assertMobileMenuKeyboard(page, source, capture, artifactDir,
                                account.label + '-navigation-tablet-' + theme + '.png');
                        }
                        profileResult.checks.push({ route, viewport: 'tablet', theme, tokens,
                            state: 'final-tablet-route', axeStatus: 'passed', status: 'passed' });
                    } catch (error) {
                        routeCaseFailureCount += 1;
                        const code = safeRouteAssertionCode(error);
                        const finding = { profileIndex, route, viewport: 'tablet', theme,
                            state: 'final-tablet-route', phase, code, status: 'failed',
                            ...(code === 'CRM_OPERATIONAL_TYPOGRAPHY' && Array.isArray(error.typographyDiagnostics) ? { typography: error.typographyDiagnostics } : {}) };
                        if (results.failures.length < MAX_A11Y_DIAGNOSTICS) results.failures.push(finding);
                        profileResult.checks.push(finding);
                        process.stderr.write('CRM_FINAL_TABLET_DIAGNOSTIC=' + JSON.stringify(finding) + '\n');
                    }
                }
            }
        }
        results.profiles.push(profileResult);
        await context.close();
    }
    if (artifactDir) await writeFile(resolve(artifactDir, 'results.json'), `${JSON.stringify({ ...results, candidateSha, target: local ? 'local-isolated' : 'remote-isolated', previewSha: process.env.CRM_E2E_PREVIEW_SHA ?? null, deploymentId: process.env.CRM_E2E_DEPLOYMENT_ID ?? null }, null, 2)}\n`);
    if (routeCaseFailureCount) {
        fail(routeCaseFailureCount + ' route/viewport/theme case(s) failed or stopped before completing their assertions; ' +
            a11yFailureCount + ' additional accessibility/layout findings. Remaining isolated cases attempted; matrix NOT certified.');
    } else if (a11yFailureCount) {
        fail('WCAG remains unresolved in ' + a11yFailureCount +
            ' audited combination(s) across ' + a11yFailedRoutes.size +
            ' route(s). Full matrix was audited but not certified.');
    } else {
        process.stdout.write(`E2E_AUTHENTICATED_SMOKE=PASSED: ${results.profiles.length} profile(s), ${results.profiles.reduce((total, profile) => total + profile.checks.length, 0)} visual route checks.\n`);
    }
} catch (error) {
    results.failures.push({ message: error instanceof Error ? error.message : 'Unknown E2E failure.' });
    fail(error instanceof Error ? error.message : 'Unknown E2E failure.');
} finally {
    await browser?.close();
}
