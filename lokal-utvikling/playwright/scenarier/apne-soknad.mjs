// Logger inn forelderen og åpner forsiden i søknaden uten å fylle ut noe. Brukes med VIS=1 HOLD=1 når du vil teste selv.
// node run.mjs scenarier/apne-soknad.mjs <familie> <mor|far|medfar>
export default async ({ som, familie, args }) => {
    const [navn, hvem] = args;
    const fam = familie(navn);
    if (!fam[hvem]) throw new Error(`Familien ${navn} har ingen ${hvem}`);
    const p = await som(`${navn}-${hvem}`, 'soknad', fam[hvem]);
    await p.locator('main, #app').first().waitFor();
    console.log('ÅPNET', p.url());
};
