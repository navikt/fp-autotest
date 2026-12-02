// Førstegangssøknad fra mor med ferie i planen. Ferien regnes ut fra fødselsdatoen, ellers termindatoen.
// node run.mjs scenarier/ny-soknad-ferie.mjs <familie> <mk|fp|to|mellom>
//   mk: to uker ferie i mødrekvoten (fra uke 8), resten flyttes
//   fp: to uker ferie i fellesperioden (fra uke 20), resten flyttes
//   to: én uke ferie i mødrekvoten (uke 8) og én i fellesperioden (uke 20)
//   mellom: to uker ferie rett etter mødrekvoten (uke 15), fellesperioden flyttes
import * as S from '../lib/soknad.mjs';

const fraNorsk = (d) => {
    const [dd, mm, åååå] = d.split('.').map(Number);
    return new Date(Date.UTC(åååå, mm - 1, dd));
};
const tilNorsk = (d) => d.toISOString().slice(0, 10).split('-').reverse().join('.');

// Mandag i uka `uker` uker etter datoen, til fredag `lengde` uker senere
const ferie = (dato, uker, lengde) => {
    const start = fraNorsk(dato);
    start.setUTCDate(start.getUTCDate() + uker * 7);
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    const slutt = new Date(start);
    slutt.setUTCDate(slutt.getUTCDate() + lengde * 7 - 3);
    return { fom: tilNorsk(start), tom: tilNorsk(slutt) };
};

// Første hverdag etter mødrekvoten (dato + 15 uker), `lengde` uker fram til en hverdag
const etterMødrekvote = (dato, lengde) => {
    const start = fraNorsk(dato);
    start.setUTCDate(start.getUTCDate() + 15 * 7);
    while ([0, 6].includes(start.getUTCDay())) start.setUTCDate(start.getUTCDate() + 1);
    const slutt = new Date(start);
    slutt.setUTCDate(slutt.getUTCDate() + lengde * 7 - 1);
    while ([0, 6].includes(slutt.getUTCDay())) slutt.setUTCDate(slutt.getUTCDate() - 1);
    return { fom: tilNorsk(start), tom: tilNorsk(slutt) };
};

const VARIANTER = {
    mk: (d) => [ferie(d, 8, 2)],
    fp: (d) => [ferie(d, 20, 2)],
    to: (d) => [ferie(d, 8, 1), ferie(d, 20, 1)],
    mellom: (d) => [etterMødrekvote(d, 2)],
};

export default async ({ som, familie, args }) => {
    const [navn, variant] = args;
    if (!VARIANTER[variant]) throw new Error(`Ukjent variant ${variant}. Bruk ${Object.keys(VARIANTER).join(', ')}`);
    const fam = familie(navn);
    const dato = fam.fødselsdato ?? fam.termindato;
    if (!dato) throw new Error(`Familien ${navn} har verken fødselsdato eller termindato`);
    const perioder = VARIANTER[variant](dato);
    console.log('FERIE', perioder.map((f) => `${f.fom}-${f.tom}`).join(', '));
    const p = await som(`${navn}-mor`, 'soknad', fam.mor);
    await S.slettUtkast(p);
    await S.start(p);
    await S.fyllUt(p, {
        rolle: 'mor',
        termin: fam.fødselsdato ? undefined : fam.termindato,
        fødselTermin: fam.fødselsdato,
        annenPart: fam.fødselsdato ? undefined : { fnr: fam.far, fornavn: 'Test', etternavn: 'Far' },
        send: true,
        vedPlan: async (p) => {
            console.log('PLAN FØR', await S.planSomTekst(p), '|', await S.planInfo(p));
            for (const f of perioder) await S.leggTilFerie(p, { ...f, forelder: 'MOR', flytt: true });
            console.log('PLAN ETTER', await S.planSomTekst(p), '|', await S.planInfo(p));
        },
    });
};
