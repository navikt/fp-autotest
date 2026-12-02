// Lister behandlingene i saken fra fpsak-API-et, eldste først: type, status, om den står på vent, åpne aksjonspunkt og behandlingsårsaker.
// node run.mjs scenarier/sjekk-behandlinger.mjs <sak>
export default async ({ fpsak, args }) => {
    const [sak] = args;
    const p = await fpsak(sak);
    const { origin } = new URL(p.url());
    const hent = async (url) => {
        const resp = await p.request.get(url);
        if (!resp.ok()) throw new Error(`fpsak-API svarte HTTP ${resp.status()} for ${url}`);
        return resp.json();
    };
    const kode = (x) => (x && typeof x === 'object' ? x.kode : x);
    const full = await hent(`${origin}/fpsak/api/fagsak/full?saksnummer=${sak}`);
    for (const b of [...full.behandlinger].sort((x, y) => String(x.opprettet).localeCompare(String(y.opprettet)))) {
        const detaljer = await hent(`${origin}/fpsak/api/behandling?uuid=${b.uuid}`);
        const vent = detaljer.behandlingPåVent ? `${detaljer.venteÅrsakKode ?? 'på vent'} til ${detaljer.fristBehandlingPåVent ?? '?'}` : '-';
        const ap = (detaljer.aksjonspunkt ?? []).filter((a) => a.status === 'OPPR').map((a) => a.definisjon).join(',') || '-';
        const årsaker = (b.behandlingÅrsaker ?? []).map((a) => kode(a.behandlingArsakType)).join(',') || '-';
        console.log('BEHANDLING', kode(b.type), kode(b.status), String(b.opprettet).slice(0, 19), `vent=${vent}`, `ap=${ap}`, `årsak=${årsaker}`);
    }
};
