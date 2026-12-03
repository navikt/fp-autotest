---
name: playwright-lokal-testing
description: Run local manual UI tests with Playwright against fp-autotest's local Docker Compose environment. Use this skill only when the developer explicitly asks for Playwright.
---

# Local Playwright Testing

Use `lokal-utvikling/playwright/` only when the developer explicitly asks for Playwright. This skill is the source of truth for setup and use.

## Paths and prerequisites

- All paths are relative to the fp-autotest repo root. Run every command in this skill with `lokal-utvikling/playwright` as the working directory (`workdir`), even though `AGENTS.md` otherwise uses the repo root.
- Node.js 20.11 or newer is required.
- The local value chain in `lokal-utvikling/docker-compose-lokal` must be running. Do not run `docker ps` to check whether the environment is up; Docker is often blocked in the sandbox. Run `scripts/familie.sh` or `run.mjs` directly. They check `localhost` ports and report clearly if a service is down.

For first-time setup, with `lokal-utvikling/playwright` as the working directory, run:

```bash
npm install
npx playwright install chromium
```

## Basic commands

With `lokal-utvikling/playwright` as the working directory:

```bash
scripts/familie.sh B1 termin auto mor
OKT=B1 node run.mjs scenarier/ny-soknad.mjs B1 mor
OKT=B1 node run.mjs scenarier/behandle.mjs <sak>
OKT=B1 node run.mjs scenarier/sjekk-sak.mjs B1 mor <sak>
OKT=B1 scripts/fodselshendelse.sh B1 <åååå-mm-dd>
```

`familie.sh` creates a test family with a unique name and an økt with the same name. Use the saksnummer from submission where commands show `<sak>`. `fodselshendelse.sh` sends a fødselshendelse for the family. `run.mjs` resolves scenarios and `.state/` relative to its own location.

## Sessions (økter)

All state (family files, logins, and logs) is in `.state/okter/<økt>/`. Only the login lock, `.innlogging-lock`, is directly in `.state/`.

- `scripts/familie.sh` creates the økt. Without `OKT`, the økt is named after the family. The script prints `OKT=<økt>` at the end.
- `run.mjs`, `fodselshendelse.sh`, and `stopp-familie.sh` require `OKT`. Without it, they stop and list the available økter.
- `familie.sh` keeps at most 10 økter (`MAKS_OKTER=<n>` changes the limit). When creating a new økt, it deletes the least recently used ones.
- An økt in use is never deleted. This includes økter with a background Maven process (`mvn.pid`) or a running `run.mjs` (`kjorer-<pid>.pid`). If all økter are in use, `familie.sh` warns and leaves them intact.
- Multiple økter can run in parallel. Maven startup is serialized by the lock at `.state/okter/.mvn-lock`.

Do not delete `.state/` or økter manually.

## Ask before starting a run

- For more than one sak or family, ask whether to run in parallel (up to 5 at a time) or one at a time.
- For one sak when the developer has not specified browser mode, ask whether to run with a visible browser (`VIS=1`) or headless. Phrases such as «vis meg», «vis i gui», «vis i nettleser», or «åpne i nettleser» specify a visible browser (`VIS=1`), so start directly without asking.

## Browser mode

Default mode is headless. Set `VIS=1` or `HEADED=1` for a visible browser (`SLOWMO=2000` ms per action by default; override with `SLOWMO=<ms>`). On success the window stays open for 10 seconds (`SLUTTPAUSE=<sec>`); on failure an error banner is shown and the window stays open for 15 seconds (`FEILPAUSE=<sec>`). Use `HOLD=1` to keep the window open until closed manually, or `HOLD=0` to close immediately. With `HOLD=1` the process keeps running in the background until the window is closed, so start it in the background and report the `ÅPNET <url>` line when printed. `VIS=1` alone, without `HOLD`, closes the window after `SLUTTPAUSE` seconds.

Run all multiple or parallel cases headless. Never use `VIS=1` in parallel. If a case fails during a parallel run, ask whether to rerun that single failing case with `VIS=1`.

If a headless run shows a frontend error, such as a validation error, unexpected or unusual text, `SIDEFEIL`, or an unexpected UI state, ask whether to open the browser with `VIS=1` for that failing case instead of taking screenshots. Rerun the failing scenario with `VIS=1` to investigate. You can use `VIS=1 HOLD=1` with scenarios such as `sjekk-sak.mjs` or `sjekk-fpsak.mjs` when the developer wants the window held open.

If Chromium cannot start with `VIS=1` because the sandbox blocks it or no display is available, tell the developer, include the exact error, and give the exact command they can run outside the sandbox. Do not silently fall back to headless.

For agent runs with `VIS=1`, do not set `HOLD=1` unless the developer asks to keep the window open. This lets failures return to the agent after `FEILPAUSE`, or immediately with `HOLD=0`.

## Wait for the saksnummer

After submitting a søknad, wait at most 30 seconds for `Inntektsmelding sendt` in the family log (`.state/okter/<økt>/familie-<navn>.log`; the saksnummer is logged there, never in `familie-<navn>.txt`). Use short tool calls, with a timeout of at most 45 seconds per call. If the line does not appear, stop waiting for the log and run `scenarier/finn-saksnummer.mjs <familie> <forelder>` instead. Tell the developer that the inntektsmelding is not confirmed as sent and the sak may remain on hold for an inntektsmelding in fpsak.

## Verifying in fpsak

When the prompt asks to verify, show, or check a søknad in fpsak, the behandling must not end up stuck «på vent» as its final state:

- **Inntektsmelding**: Run `scripts/familie.sh` with `auto` (not `ingen`) so inntektsmelding is sent automatically and the behandling does not stay on vent waiting for inntektsmelding.
- **Tidlig søknad**: Unless the developer explicitly asks for it, never let the first uttaksdag be more than 3 weeks in the future (fpsak puts the behandling on vent when it is more than 4 weeks ahead). Termindato and fødselsdato may be later. Watch out for far/medmor starting after mødrekvoten and custom plans with a late start. If a behandling still ends up on vent for tidlig søknad, run `OKT=<økt> node run.mjs scenarier/gjenoppta-behandling.mjs <sak>` before checking or showing it in fpsak.

## Progress and reporting

Give the developer brief status updates when a step takes time, for example while writing scenario files, starting families, or running several steps in sequence. When reporting test results, say whether the Vite server or Docker image was used.

## Vite or Docker

Without an explicit setting, `run.mjs` automatically detects the mode. It checks whether the Vite servers respond on port 9114 for søknad and port 9110 for oversikt. Set `VITE=0` to use the Docker image or `VITE=1` to use Vite. Vite mode requires the servers to be running.

## Standard scenarios

Run a scenario with `OKT=<økt> node run.mjs scenarier/<scenario>.mjs <arguments>`.

| Scenario | Use |
|---|---|
| `ny-soknad.mjs` | Sends a førstegangssøknad with the standard plan. |
| `ny-soknad-ferie.mjs` | Sends a førstegangssøknad from mor with ferie in the plan (`mk`, `fp`, `to`, or `mellom`). |
| `soknad-med-plan.mjs` | Sends a førstegangssøknad after changing the plan (`SLETT`/`NY`). |
| `endring-legg-til.mjs` | Sends an endringssøknad that adds a period to the plan. |
| `endring-legg-til-ferie.mjs` | Adds a ferieperiode to the plan in an endringssøknad. |
| `endring-slett-periode.mjs` | Sends an endringssøknad that deletes a period or replaces it with ferie. |
| `behandle.mjs` | Processes the sak and makes a vedtak. |
| `gjenoppta-behandling.mjs` | Resumes a behandling that is waiting. |
| `los-dokumentasjon.mjs` | Resolves the «Kontroller dokumentasjon» aksjonspunkt. |
| `los-uttak.mjs` | Resolves an uttak aksjonspunkt and approves the uttak. |
| `sjekk-sak.mjs` | Shows the oversikt and status in fpsak. |
| `sjekk-fpsak.mjs` | Shows status and uttak in fpsak. |
| `sjekk-behandlinger.mjs` | Lists the sak's behandlinger with status, waits, and open aksjonspunkter. |
| `finn-saksnummer.mjs` | Finds a forelder's saksnummer through the oversikt. |
| `apne-soknad.mjs` | Logs in and opens the søknad without filling anything in. Use with `VIS=1 HOLD=1`. |
| `apne-fpsak.mjs` | Opens the sak in fpsak without changing anything. Takes `<sak>` (saksnummer, for example `302`), not the family name. Use with `VIS=1 HOLD=1`. |
| `uttak-api.mjs` | Shows uttak per period from the fpsak API. |
| `dump-steg.mjs` | Shows text and fields on a søknadssteg. |
| `dump-fpsak.mjs` | Shows text and fields in fpsak. |

## Own scenarios

Do not create one-off scripts in temporary folders. Reuse `lib/` and put custom scenarios in `scenarier/lokalt/`. This directory is git-ignored.

Check `scenarier/` and `scenarier/lokalt/` (if it exists) for a scenario to reuse or adapt before writing a new one. Local scenarios are not updated when the frontend changes, so verify they still work. Give new scenarios a descriptive filename and a first-line comment describing what they do, so they are easy to find next time. A scenario useful to others can be moved to `scenarier/` with a PR.

For example, a scenario can send a søknad like this:

```js
import * as S from '../../lib/soknad.mjs';
export default async ({ som, familie, args }) => {
  const fam = familie(args[0]);
  const p = await som('B1-mor', 'soknad', fam.mor);
  await S.slettUtkast(p);
  await S.start(p);
  await S.fyllUt(p, { termin: fam.termindato, annenPart: { fnr: fam.far }, send: true });
};
```

Run it with `OKT=<økt> node run.mjs scenarier/lokalt/<scenario>.mjs <familie>`.

### Waiting and scenario patterns

Avoid hard-coded waits (`waitForTimeout`, `setTimeout`) and `waitForLoadState('networkidle')` in new scenarios. Fixed waits make runs unnecessarily slow and fail when the machine is under load.

- **Calendar as the default view**: Helpers in `lib/soknad.mjs` (`leggTilPeriode`, `leggTilFerie`, `leggTilUtsettelse`, `leggTilPause`, and `slettPeriode` when a date is supplied) use the calendar view by default, as most users do in production. `slettPeriode` and `endreTilFerie`, as well as `endring-slett-periode.mjs` and `soknad-med-plan.mjs`, support date ranges (`dd.mm.åååå-dd.mm.åååå`) in calendar view and row starts in list view. Month names are normalized in list view. Direct calendar operations are also available: `velgDatoerIKalender()`, `velgEnkeltdagerIKalender()`, `slettDagerIKalender()`, `fjernAlt()`, and `kalenderDagFarge()`. Set `VISNING=liste` (or `{ visning: 'liste' }`) to test list view specifically. `planSomTekst()` switches back to calendar view after reading the plan.
- **Søknad and oversikt UI changes**: Rely on Playwright's built-in auto-waiting on `click`/`fill`/`check`, or wait for the specific element to appear or disappear (`locator.waitFor()`, `state: 'hidden'` on dialogs, and `.navds-loader, .aksel-loader, [aria-busy="true"]`).
- **Optional fields and buttons**: Check `if (await loc.count())` before `.check()`/`.click()` with `.catch()`. Without the `.count()` check, Playwright silently waits for the full default timeout (10 seconds) when the element is absent.
- **Refresh a page in fpsak**: Use `F.lastPåNytt(p)` instead of `p.reload()`.
- **Wait for behandling in fpsak** (after submitting a søknad, an endringssøknad, or an aksjonspunkt): Use `F.ventPåBehandling(p, 'Revurdering')` (or `'Førstegangsbehandling'`), which polls the fpsak API instead of using fixed waits and a full page load.
- **Read uttak from fpsak**: Use `F.uttakFraApi(p)` instead of `F.uttak(p)` when you do not need to test the uttak panel in the UI.
- **Saker with multiple behandlinger**: Call `F.velgBehandling(p, 'Revurdering')` (or `'Førstegangsbehandling'`) before clicking tabs in fpsak. Otherwise the page stays on «Velg behandling» and times out after 10 seconds.

## Multiple families in one økt

The default is to run one family at a time. To create multiple independent families in one Maven run and run them in parallel, use `ANTALL=<n>` (at most 5 in parallel):

```bash
ANTALL=2 scripts/familie.sh A termin auto mor
OKT=A node run.mjs scenarier/ny-soknad.mjs A-01 mor > .state/okter/A/A-01.out 2>&1 &
OKT=A node run.mjs scenarier/ny-soknad.mjs A-02 mor > .state/okter/A/A-02.out 2>&1 &
wait
```

Families created by one `familie.sh` call share an økt (here `A`). Use `ANTALL` instead of many separate calls, or the limit of 10 økter fills up quickly. Steps for the same forelder or sak must always run in sequence. On macOS the shell is often `zsh`: avoid the variable name `status` because it is read-only, and use `bash -c '...'` for parallel loops with `&`/`wait` (this avoids `BG_NICE` and 1-indexed arrays).

Run `OKT=<økt> scripts/stopp-familie.sh <name>` when a run ends or is interrupted, so the background `ManuellSoknad` process is stopped. `scripts/familie.sh` with `auto` or `vent` returns as soon as the families are created. Do not wait for `BUILD SUCCESS` in the log; it appears only after all søknader have been sent.

## Important pitfalls

- An action gets up to 10 seconds, navigation up to 20 seconds. A scenario stops after 150 seconds by default.
- Use a unique family name for every test. Old state files can otherwise connect a run to the wrong family.
- Do not control the same parent in the same app or the same sak in fpsak from multiple runs at once. Run the steps in sequence.
- Manual aksjonspunkter send the sak for approval. A beslutter must approve the vedtak.
- Søknadens termindato cannot be more than 21 days in the past.
- When deleting or changing periods on termindato or fødselsdato in the plan, include a hyphen in the row start (for example, `'24. des. 26 -'`); otherwise the selector matches the fødselshendelse row («Termin»/«Fødsel») instead of the period.
- `scripts/familie.sh` runs offline `surefire:test` when `ManuellSoknad.class` is newer than `ManuellSoknad.java` and `pom.xml`. If other Java classes in `fp-autotest` have changed, run `MVN_BUILD=1 scripts/familie.sh ...` for a full compilation.
- The fødselsnumre from `scripts/familie.sh` are synthetic test data and may be printed while debugging.
- `nice(5) failed: operation not permitted` in the output of background runs is harmless under cplt: the sandbox blocks renicing, and the scenario still runs. Do not treat it as a failure.
