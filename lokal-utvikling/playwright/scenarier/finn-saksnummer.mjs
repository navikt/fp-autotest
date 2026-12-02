// Finner saksnummeret til forelderen via oversikten (åpner første sak og leser URL-en) og skriver ut status.
// node run.mjs scenarier/finn-saksnummer.mjs <familie> <mor|far|medfar>
import * as O from '../lib/oversikt.mjs';

export default async ({ som, familie, args }) => {
    const [navn, hvem] = args;
    const fam = familie(navn);
    if (!fam[hvem]) throw new Error(`Familien ${navn} har ingen ${hvem}`);
    const p = await som(`${navn}-${hvem}-oversikt`, 'oversikt', fam[hvem]);
    const status = await O.sak(p);
    console.log('SAKSNUMMER', p.url().match(/sak\/(\d+)/)?.[1] ?? '(ukjent)', p.url());
    console.log('STATUS', JSON.stringify(status).slice(0, 400));
};
