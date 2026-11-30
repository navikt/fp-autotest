// Felles oppstart og innlogging mot lokal verdikjede (fp-autotest/lokal-utvikling).
import { chromium } from 'playwright';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const STATE_ROOT = path.join(ROOT, '.state');
if (process.env.OKT === undefined || process.env.OKT === '') {
    const okterDir = path.join(STATE_ROOT, 'okter');
    const okter = fs.existsSync(okterDir)
        ? fs.readdirSync(okterDir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
            .map((entry) => ({ name: entry.name, mtime: fs.statSync(path.join(okterDir, entry.name)).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime)
            .map((entry) => entry.name)
        : [];
    console.error(`Mangler OKT. Kjør med OKT=<økt>. Økter: ${okter.length ? okter.join(',') : '(ingen)'}`);
    process.exit(1);
}
// Ikke punktum først: OKT=. eller OKT=.. ville pekt på .state/ eller .state/okter/.
if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(process.env.OKT)) {
    console.error(`Ugyldig OKT: ${process.env.OKT}`);
    process.exit(1);
}
export const STATE_DIR = path.join(STATE_ROOT, 'okter', process.env.OKT);
export const VITE_PORTER = { soknad: 9114, oversikt: 9110 };

export function erSynlig() {
    return (process.env.VIS && process.env.VIS !== '0') || (process.env.HEADED && process.env.HEADED !== '0') ? true : false;
}

function prøvPort(host, port, timeoutMs) {
    return new Promise((resolve) => {
        const s = net.createConnection({ host, port });
        const ferdig = (ok, code) => {
            s.destroy();
            resolve({ ok, ...(code ? { code } : {}) });
        };
        s.setTimeout(timeoutMs, () => ferdig(false, 'ETIMEDOUT'));
        s.once('connect', () => ferdig(true));
        s.once('error', (err) => ferdig(false, err.code));
    });
}

const portCache = new Map();
const sandboxVarslet = new Set();
export async function erPortÅpen(port, timeoutMs = 150) {
    if (portCache.has(port)) return portCache.get(port);
    const [v4, v6] = await Promise.all([prøvPort('127.0.0.1', port, timeoutMs), prøvPort('::1', port, timeoutMs)]);
    if ((v4.code === 'EPERM' || v6.code === 'EPERM') && !sandboxVarslet.has(port)) {
        sandboxVarslet.add(port);
        console.error(`SANDBOX BLOKKERT: Tilkobling til localhost:${port} ble avvist (EPERM). Fiks utenfor cplt: cplt config set allow.localhost ${port} (eller sandbox.allow_localhost_any true)`);
    }
    const ok = v4.ok || v6.ok;
    portCache.set(port, ok);
    return ok;
}

const godkjentePorter = new Set();
export async function sjekkPort(urlEllerPort, navn) {
    const port = typeof urlEllerPort === 'number' ? urlEllerPort : Number(new URL(urlEllerPort).port);
    if (godkjentePorter.has(port)) return;
    const [v4, v6] = await Promise.all([prøvPort('127.0.0.1', port, 300), prøvPort('::1', port, 300)]);
    if (v4.code === 'EPERM' || v6.code === 'EPERM') {
        throw new Error(`SANDBOX BLOKKERT: Tilkobling til ${navn} (localhost:${port}) ble avvist (EPERM). Fiks utenfor cplt: cplt config set allow.localhost ${port} (eller sandbox.allow_localhost_any true)`);
    }
    if (!v4.ok && !v6.ok) {
        const code = v4.code ?? v6.code;
        throw new Error(`TJENESTE NEDE: ${navn} svarer ikke på localhost:${port} (${code ?? 'ingen svar'}). Sjekk at lokal verdikjede kjører (lokal-utvikling/docker-compose-lokal).`);
    }
    godkjentePorter.add(port);
}

function medDokumentFeil(page, oppgave, kontekst) {
    let avbryt;
    let avgjort = false;
    const feilPromise = new Promise((_, reject) => {
        avbryt = (feil) => {
            if (avgjort) return;
            avgjort = true;
            reject(feil);
        };
    });
    const response = (r) => {
        if (r.request().resourceType() !== 'document' || ![403, 502, 503, 504].includes(r.status()) || r.url().includes('login.nav.no')) return;
        const status = r.status();
        const svarUrl = new URL(r.url());
        const port = svarUrl.port || (svarUrl.protocol === 'https:' ? '443' : '80');
        const årsak = status === 403
            ? `sannsynlig sandbox- eller proxy-blokkering. Fiks utenfor cplt: cplt config set allow.localhost ${port} (eller sandbox.allow_localhost_any true)`
            : 'tjenesten bak proxyen svarer ikke.';
        avbryt(new Error(`${kontekst}: HTTP ${status} på ${r.url()}; ${årsak}`));
    };
    const requestfailed = (req) => {
        if (req.resourceType() !== 'document') return;
        const errorText = req.failure()?.errorText ?? '';
        if (!/ERR_CONNECTION_REFUSED|ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY_CONNECTION_FAILED|ERR_ACCESS_DENIED|ERR_BLOCKED_BY_CLIENT/.test(errorText)) return;
        const årsak = errorText.includes('ERR_CONNECTION_REFUSED')
            ? 'lokal tjeneste svarer ikke; sjekk at tjenesten kjører.'
            : 'sannsynlig sandbox- eller proxy-blokkering; sjekk cplt-tilgang til localhost og proxyoppsettet.';
        avbryt(new Error(`${kontekst}: dokumentforespørselen til ${req.url()} feilet (${errorText}); ${årsak}`));
    };
    page.on('response', response);
    page.on('requestfailed', requestfailed);
    return Promise.race([Promise.resolve(oppgave), feilPromise]).finally(() => {
        page.off('response', response);
        page.off('requestfailed', requestfailed);
    });
}

export function startBrowser({ vis = erSynlig(), slowMo } = {}) {
    const delay = slowMo ?? (vis ? Number(process.env.SLOWMO ?? 2000) : 0);
    return chromium.launch({
        executablePath: process.env.CHROMIUM || undefined,
        headless: !vis,
        ...(delay ? { slowMo: delay } : {}),
    }).catch((err) => {
        if (vis) throw new Error(`Synlig nettleser kunne ikke startes (manglende display eller sandbox-begrensning): ${err.message}`);
        throw err;
    });
}

export async function åpne({ state, browser: delt } = {}) {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const browser = delt ?? (await startBrowser());
    const statePath = state ? path.join(STATE_DIR, `${state}.json`) : undefined;
    const ctx = await browser.newContext({
        viewport: erSynlig() ? null : { width: 1300, height: 1000 },
        storageState: statePath && fs.existsSync(statePath) ? statePath : undefined,
    });
    const page = await ctx.newPage();
    if (erSynlig()) await page.bringToFront().catch(() => {});
    page.setDefaultTimeout(10000); // ingen handling skal vente mer enn 10 s lokalt
    page.setDefaultNavigationTimeout(20000);
    // Ufangede feil i siden (f.eks. kast i onSubmit) vises ellers ikke, og ser ut som om knappen ikke virker.
    page.on('pageerror', (e) => console.log('SIDEFEIL', e.message.slice(0, 300)));
    if (process.env.KONSOLL) page.on('console', (m) => m.type() === 'error' && console.log('KONSOLL', m.text().slice(0, 300)));
    page.on('response', (r) => {
        if (r.status() >= 400 && !r.url().includes('login.nav.no')) console.log('HTTP', r.status(), r.url().slice(0, 150));
        // NAVIGASJON=1 viser dokumentforespørsler (metode, status, adresse uten query), f.eks. for å følge innloggingen.
        if (process.env.NAVIGASJON && r.request().resourceType() === 'document') {
            const loc = r.headers()['location']?.split('?')[0];
            console.log('NAV', r.request().method(), r.status(), r.url().split('?')[0], loc ? `-> ${loc}` : '');
        }
    });
    const lagreState = async () => {
        if (!statePath) return;
        const tmp = `${statePath}.${process.pid}.tmp`;
        try {
            await ctx.storageState({ path: tmp });
            // Rename gjør skrivingen atomisk når flere kjøringer deler fpsak.json.
            fs.renameSync(tmp, statePath);
        } finally {
            fs.rmSync(tmp, { force: true });
        }
    };
    const lukk = async () => {
        await lagreState().catch(() => {});
        await ctx.close().catch(() => {});
        if (!delt) await browser.close().catch(() => {});
    };
    return { browser, ctx, page, lagreState, lukk };
}

// Selvbetjening via wonderwall (ID-porten i VTP). vite: port til lokal vite-server skal brukes (cookie via /vite-on).
export const APPER = {
    soknad: 'http://localhost:9101/foreldrepenger/soknad',
    oversikt: 'http://localhost:9100/foreldrepenger/oversikt',
    svp: 'http://localhost:9102/svangerskapspenger/soknad',
    es: 'http://localhost:9103/engangsstonad',
};

const APP_KLAR = '#app :is(h1,h2,button,input)';

// VTP lagrer nonce fra ID-porten i én felles plass, så samtidige innlogginger overskriver hverandre
// (se «Kjente fallgruver» i README.md). Låsen slipper én innlogging gjennom om gangen på tvers av prosesser,
// fra skjemaet åpnes til Wonderwall har vekslet koden i callbacken.
const INNLOGGING_LÅS = path.join(STATE_ROOT, '.innlogging-lock');

function låsErForeldet() {
    try {
        const pid = Number(fs.readFileSync(path.join(INNLOGGING_LÅS, 'pid'), 'utf8'));
        try {
            process.kill(pid, 0);
        } catch (e) {
            if (e.code === 'ESRCH') return true; // eieren lever ikke lenger (f.eks. stoppet av TIDSGRENSE)
        }
    } catch {
        // pid-fila mangler eller skrives akkurat nå, se på alderen
    }
    try {
        return Date.now() - fs.statSync(INNLOGGING_LÅS).mtimeMs > 60000;
    } catch {
        return false;
    }
}

async function taInnloggingslås() {
    fs.mkdirSync(STATE_ROOT, { recursive: true });
    const start = Date.now();
    for (;;) {
        try {
            fs.mkdirSync(INNLOGGING_LÅS);
            fs.writeFileSync(path.join(INNLOGGING_LÅS, 'pid'), String(process.pid));
            break;
        } catch (e) {
            if (e.code !== 'EEXIST') throw e;
            if (låsErForeldet()) fs.rmSync(INNLOGGING_LÅS, { recursive: true, force: true });
            else await new Promise((r) => setTimeout(r, 100));
        }
    }
    const ventet = (Date.now() - start) / 1000;
    if (ventet >= 1) console.log(`INNLOGGINGSLÅS ventet ${ventet.toFixed(1)} s`);
    let sluppet = false;
    return () => {
        if (sluppet) return;
        sluppet = true;
        fs.rmSync(INNLOGGING_LÅS, { recursive: true, force: true });
    };
}

export async function loggInnSelvbetjening(page, app, fnr, { vite = true } = {}) {
    const url = APPER[app] ?? app;
    await sjekkPort(url, app);
    return medDokumentFeil(page, (async () => {
        const slippLås = await taInnloggingslås();
        try {
            await page.goto(url, { waitUntil: 'domcontentloaded' });
            await page.locator(`input[name=code], ${APP_KLAR}`).first().waitFor({ timeout: 20000 });
            if (await page.locator('input[name=code]').count()) {
                await sjekkPort(8060, 'VTP');
                await page.fill('input[name=code]', fnr);
                const callback = page.waitForResponse((r) => r.url().includes('/oauth2/callback'), { timeout: 20000 });
                await page.click('input[type=submit]');
                await callback; // Wonderwall har vekslet koden hos VTP, nonce er brukt
                slippLås();
                await page.locator(APP_KLAR).first().waitFor({ timeout: 20000 }).catch(async (e) => {
                    // Viser hvor nettleseren havnet etter innloggingen (adresse uten query og sidetekst).
                    const tekst = (await page.locator('body').innerText().catch(() => ''));
                    console.log('INNLOGGING STOPPET', page.url().split('?')[0], '|', tekst.replace(/\s+/g, ' ').slice(0, 400));
                    throw e;
                });
            }
        } finally {
            slippLås();
        }
        if (vite) {
            const cookies = await page.context().cookies(url);
            if (!cookies.some((c) => /vite/i.test(c.name))) {
                await page.goto(`${url}/vite-on`, { waitUntil: 'domcontentloaded' });
                await page.goto(url, { waitUntil: 'domcontentloaded' });
                await page.locator(APP_KLAR).first().waitFor({ timeout: 20000 });
            }
        }
        const cookieNei = page.locator('#consent-banner-dialog').getByRole('button', { name: 'Nei', exact: true });
        if (await cookieNei.isVisible().catch(() => false)) {
            await cookieNei.click().catch(() => {});
        }
    })(), app);
}

// fpsak-frontend via Entra ID i VTP.
// Dokumenttittelen skiller sidene: fpsak har en fast <title> i index.html, mens VTP-siden «Velg bruker» har en annen.
// Ikke let etter brukernavnet på siden: det står også i fpsak-headeren, og temaer (f.eks. juletemaet) endrer hvordan det vises.
const FPSAK_TITTEL = 'Foreldrepengeløsningen';

export async function loggInnFpsak(page, saksnummer, bruker = 'Sara Saksbehandler') {
    const url = `http://localhost:9000/fagsak/${saksnummer}/`;
    await sjekkPort('http://localhost:9000', 'fpsak');
    return medDokumentFeil(page, (async () => {
        const klarLoc = page.getByText(/Behandlingsstatus|Velg behandling/).first();
        const slippLås = await taInnloggingslås();
        try {
            await page.goto(url, { waitUntil: 'domcontentloaded' });
            if ((await page.title()) !== FPSAK_TITTEL) {
                // VTP-siden har én lenke per bruker til /oauth2/callback.
                const brukerLenke = page.locator('a[href*="/oauth2/callback"]').filter({ hasText: bruker }).first();
                await brukerLenke.waitFor({ timeout: 20000 }).catch(async (e) => {
                    const tittel = await page.title().catch(() => '?');
                    throw new Error(`Fant verken fpsak (tittel «${FPSAK_TITTEL}») eller VTP-brukeren «${bruker}» på ${page.url().split('?')[0]} (tittel «${tittel}»): ${e.message}`);
                });
                await brukerLenke.click();
                await page.waitForURL(/fagsak/);
            }
        } finally {
            slippLås();
        }
        await klarLoc.waitFor({ timeout: 20000 });
        await page.locator('.navds-loader, .aksel-loader, [aria-busy="true"]').first().waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
    })(), 'fpsak');
}

export const tekstlinjer = async (loc) =>
    (await loc.innerText())
        .split('\n')
        .map((s) => s.trim())
        .filter((s) => s && !/^([0-9]{1,2}|ma|ti|on|to|fr|lø|sø)$/.test(s));

// spec 'navn=verdi,label:Ledetekst=verdi,velg:Ledetekst=Valgtekst,sjekk:Ledetekst,klikk:Knappetekst,...': krysser av radio/checkbox med verdien, ellers fylles feltet (input, textarea, select).
// klikk: klikker knappen med teksten. Gjøres i rekkefølge, slik at betingede felt rekker å dukke opp.
export async function fyllFelt(p, spec) {
    for (const par of (spec ?? '').split(',').filter(Boolean)) {
        if (par.startsWith('sjekk:')) {
            await p.getByLabel(par.slice(6)).first().check();
            await p.waitForTimeout(600);
            continue;
        }
        if (par.startsWith('klikk:')) {
            await p.getByRole('button', { name: par.slice(6), exact: true }).first().click();
            await p.waitForTimeout(800);
            continue;
        }
        const i = par.indexOf('=');
        const [n, v] = [par.slice(0, i), par.slice(i + 1)];
        if (n.startsWith('velg:')) {
            await p.getByRole('combobox', { name: n.slice(5) }).selectOption({ label: v });
            await p.waitForTimeout(500);
            continue;
        }
        if (n.startsWith('label:')) {
            await p.getByLabel(n.slice(6)).first().fill(v);
            await p.keyboard.press('Tab');
            await p.waitForTimeout(500);
            continue;
        }
        const valg = p.locator(`input[name="${n}"][value="${v}"]`);
        if (await valg.count()) await valg.first().check();
        else {
            const felt = p.locator(`[name="${n}"]`).first();
            if ((await felt.evaluate((e) => e.tagName)) === 'SELECT') await felt.selectOption(v);
            else await felt.fill(v);
            await p.keyboard.press('Tab');
        }
        await p.waitForTimeout(500);
    }
}
