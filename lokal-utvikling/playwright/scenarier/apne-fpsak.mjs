// Åpner saken i fpsak uten å lese eller endre noe. Brukes med VIS=1 HOLD=1 når du vil teste selv.
// node run.mjs scenarier/apne-fpsak.mjs <sak> [Førstegangsbehandling|Revurdering]
import * as F from '../lib/fpsak.mjs';

export default async ({ fpsak, args }) => {
    const [sak, behandling] = args;
    const p = await fpsak(sak);
    if (behandling) await F.velgBehandling(p, behandling).catch(() => {});
    console.log('ÅPNET', p.url());
};
