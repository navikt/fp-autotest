// Gjenopptar en behandling på vent via Behandlingsmeny i fpsak og venter til den trenger noe eller er ferdig.
// node run.mjs scenarier/gjenoppta-behandling.mjs <sak> [Førstegangsbehandling|Revurdering]
import * as F from '../lib/fpsak.mjs';

export default async ({ fpsak, args }) => {
    const [sak, type = 'Førstegangsbehandling'] = args;
    const p = await fpsak(sak);
    await F.velgBehandling(p, type).catch(() => {});
    const før = await F.påVent(p, type);
    console.log('FØR', før ?? 'ikke på vent');
    if (!før) return;
    await p.getByRole('button', { name: 'Behandlingsmeny', exact: true }).click();
    await p.getByRole('button', { name: /Fortsett behandlingen|Gjenoppta/ }).first().click();
    const ok = p.getByRole('dialog').getByRole('button', { name: /^(OK|Fortsett|Ja)$/ });
    if (await ok.count()) await ok.first().click();
    const r = await F.ventPåBehandling(p, type);
    console.log('ETTER', r.grunn, r.påVent ?? '', '| STATUS', r.api?.status, '| AP', JSON.stringify(r.api?.aksjonspunkt ?? []));
};
