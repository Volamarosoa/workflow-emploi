// Une fonction par site. Chacune rend des offres au même format.
//
// Seules des API publiques prévues pour cet usage sont appelées ici. Asako, LinkedIn
// et Indeed interdisent la collecte automatique : ils passent par l'ajout manuel.
import type { Offre } from '../types';
import { dateLimite, htmlVersTexte, lireInstant, normaliser } from './texte.ts';

export type OffreRecue = Pick<Offre, 'titre' | 'entreprise' | 'description' | 'lieu' | 'eligible' | 'contrat' | 'publiee_le' | 'fin_annonce' | 'date_limite'> & { source: string; url: string };

const RECHERCHES = ['data engineer', 'analytics engineer', 'etl', 'full stack developer', 'react developer', 'node developer', 'python developer', 'qa engineer', 'test automation'];
const MONDE = new Set(['worldwide', 'anywhere', 'global', 'anywhere in the world', 'international', 'madagascar', 'africa', 'emea', 'sub saharan africa', 'east africa', 'afrique']);

/** Un poste à distance est-il ouvert depuis Madagascar ? */
export function eligibilite(lieux: string[]): Offre['eligible'] {
  // « Remote » seul ne dit pas d'où.
  const noms = lieux.map((l) => normaliser(l.replace(/\bonly\b/gi, ''))).filter((n) => n && n !== 'remote');
  if (!noms.length) return 'inconnu';
  return noms.some((n) => (MONDE.has(n) || /\b(worldwide|anywhere|madagascar|africa|emea)\b/.test(n)) && !n.includes('south africa')) ? 'oui' : 'non';
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function lire(adresse: string, parametres: Record<string, string | number> = {}): Promise<any> {
  const requete = Object.entries(parametres).map(([c, v]) => `${c}=${encodeURIComponent(v)}`).join('&');
  for (let essai = 0; ; essai++) {
    const arret = new AbortController();
    const minuterie = setTimeout(() => arret.abort(), 30000);
    try {
      const r = await fetch(requete ? `${adresse}?${requete}` : adresse, { headers: { 'User-Agent': 'workflow-emploi/1.0 (usage personnel)' }, signal: arret.signal });
      if (r.ok) return await r.json();
      if (r.status !== 429 || essai === 2) throw new Error(`Réponse ${r.status}`);
      const demande = Number(r.headers.get('Retry-After'));
      await attendre(Math.min(demande || 5 * (essai + 1), 20) * 1000);
    } finally {
      clearTimeout(minuterie);
    }
  }
}

type Brute = { url: string; titre: string; entreprise: string; description: string; lieux: string[]; publiee: unknown; fin?: unknown; contrat?: string; eligible?: Offre['eligible'] };

function offre(source: string, b: Brute): OffreRecue {
  const description = htmlVersTexte(b.description);
  return {
    source, url: b.url, titre: htmlVersTexte(b.titre), entreprise: htmlVersTexte(b.entreprise), description,
    lieu: b.lieux.join(', '), eligible: b.eligible ?? eligibilite(b.lieux), contrat: b.contrat ?? '',
    publiee_le: lireInstant(b.publiee), fin_annonce: lireInstant(b.fin), date_limite: dateLimite(description),
  };
}

const separer = (lieux: string | null) => (lieux ?? '').split(',').map((l) => l.trim());

/** Le filtre pays rend les postes ouverts à Madagascar, mondiaux compris. */
async function himalayas(depuis: string | null): Promise<OffreRecue[]> {
  const offres = new Map<string, OffreRecue>();
  for (const q of RECHERCHES) {
    for (let page = 1; page <= 5; page++) {
      const d = await lire('https://himalayas.app/jobs/api/search', { q, country: 'MG', sort: 'recent', page });
      const recues: OffreRecue[] = d.jobs.map((j: any) => {
        const o = offre('Himalayas', {
          url: j.applicationLink, titre: j.title, entreprise: j.companyName, description: j.description,
          lieux: j.locationRestrictions?.length ? j.locationRestrictions : ['Worldwide'],
          publiee: j.pubDate, fin: j.expiryDate, contrat: j.employmentType ?? '', eligible: 'oui',
        });
        offres.set(j.guid, o);
        return o;
      });
      // Les plus récentes d'abord : une page entièrement déjà vue annonce que la suite l'est aussi.
      const dejaVue = depuis !== null && recues.every((o) => o.publiee_le !== null && o.publiee_le < depuis);
      if (page * 20 >= d.totalCount || dejaVue) break;
      await attendre(300);
    }
  }
  return [...offres.values()];
}

async function jobicy(): Promise<OffreRecue[]> {
  const offres = new Map<string, OffreRecue>();
  for (const tag of ['data', 'python', 'sql', 'react', 'typescript', 'qa', 'testing']) {
    // Sans ce filtre, presque toutes les offres reçues sont réservées à d'autres pays.
    const d = await lire('https://jobicy.com/api/jobs', { count: 100, tag, geo: 'anywhere,emea' });
    for (const j of d.jobs ?? []) {
      offres.set(String(j.id), offre('Jobicy', {
        url: j.url, titre: j.jobTitle, entreprise: j.companyName, description: j.jobDescription, lieux: separer(j.jobGeo),
        publiee: j.pubDate, fin: j.expiryDate, contrat: [j.jobType ?? []].flat().join(', '),
      }));
    }
    await attendre(500);
  }
  return [...offres.values()];
}

async function remotive(): Promise<OffreRecue[]> {
  const d = await lire('https://remotive.com/api/remote-jobs');
  return d.jobs.map((j: any) => offre('Remotive', {
    url: j.url, titre: j.title, entreprise: j.company_name, description: j.description, lieux: separer(j.candidate_required_location),
    publiee: j.publication_date, contrat: j.job_type ?? '',
  }));
}

async function remoteOk(): Promise<OffreRecue[]> {
  // Le premier élément contient les conditions d'utilisation, pas une offre.
  const d: any[] = await lire('https://remoteok.com/api');
  return d.filter((j) => j.position && j.company).map((j) => offre('Remote OK', {
    url: j.url, titre: j.position, entreprise: j.company, description: j.description, lieux: j.location ? [j.location] : [], publiee: j.date,
  }));
}

export type Resultat = { source: string; offres: OffreRecue[]; erreur: string | null };

/** Un site en panne n'arrête pas les autres. `depuis` : date au-delà de laquelle un site a déjà été lu. */
export async function chercher(depuis: Record<string, string | null> = {}): Promise<Resultat[]> {
  const sites = { Himalayas: himalayas, Jobicy: jobicy, Remotive: remotive, 'Remote OK': remoteOk };
  return Promise.all(
    Object.entries(sites).map(async ([source, f]) => {
      try {
        return { source, offres: await f(depuis[source] ?? null), erreur: null };
      } catch (e) {
        return { source, offres: [], erreur: String(e instanceof Error ? e.message : e).slice(0, 300) };
      }
    }),
  );
}
