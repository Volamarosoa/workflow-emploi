// Score sur 100, calculé par des règles : même offre, même profil, même résultat.
import type { Offre, Score } from '../types';
import { PROCHES, reperer } from './competences.ts';
import { langue, normaliser, sansAccents } from './texte.ts';

/** Le profil complet, tel que l'application le garde. */
export type ProfilComplet = {
  pays: string;
  annees_experience: number;
  langues: Record<string, string>;
  identite?: { nom?: string; telephone?: string; email?: string; liens?: string[] };
  cibles: Record<string, { cv: string; active?: boolean; titres: string[]; titres_proches: string[]; missions: string[] }>;
  competences: Record<string, string>;
};

const SOUHAITE = /nice[- ]to[- ]have|bonus|\bpreferred\b|good to have|would be (?:a |an )?(?:plus|advantage)|\b(?:a|is a|big|strong) plus\b|serait un plus|est un plus|atouts?\b|souhaite|apprecie/i;
const RUBRIQUE = /^(?:requirements?|qualifications?|responsibilit|what you|who you|about|your |you |must|we offer|benefits|profil|missions?|competences|why |how to)/i;
const ANNEES = /(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to|a)\s*(\d{1,2})\s*\+?\s*)?(?:years?|yrs?|ans)\b(.{0,60})/gi;
const DIRIGEANT = /\b(lead|staff|principal|head|architect|director|manager|expert)\b/;
const SENIOR = /(?<!mid )\b(senior|sr)\b/;
const JUNIOR = /\b(junior|jr|entry level|graduate|associate)\b/;
const STAGE = /\b(intern|internship|stage|stagiaire|alternance|working student)\b/;
const RESTRICTION = new RegExp(
  '(?:must (?:be|reside|live|work)|(?:only )?(?:open|available) (?:only )?to|applicants? must|you (?:are|live|reside)|candidates? (?:must|based|located))' +
    '[^.\\n]{0,40}\\b(?:based|located|resid\\w+|living|live|authori[sz]ed to work|citizens?|candidates|work)\\b[^.\\n]{0,30}' +
    '\\b(?:the US|U\\.?S\\.?A?|United States|UK|United Kingdom|EU|European Union|Europe|Canada|LATAM|Latin America|India|Philippines|Australia|Germany|Brazil|Poland)\\b',
  'i',
);
const TITRE_RESTREINT = /(?<!non-)(?<!non )\b(US|USA|UK|EU|Europe|LATAM|Canada|India|Philippines|Brazil)\b/i;
// Des missions d'entraînement d'IA payées à la tâche se présentent comme des postes de développement.
const TACHE_IA = new RegExp(
  '\\bpaid per (?:accepted )?task|\\$\\s?\\d+ per (?:accepted )?task|time per task|output-based|' +
    '(?:contribute to|support|focused on) (?:an? |our )?ai training|ai training (?:and data annotation|data quality|experience is not|workflows)|' +
    '(?:review|evaluate) model-generated|ai trainer',
  'i',
);
const PAIEMENT = /(?:may |will |must )?(?:require (?:a )?(?:payment|deposit)|pay a (?:registration|training) fee|frais (?:de dossier|d'inscription))/i;
const SECTEUR = /(?:significant|extensive|proven|deep|strong|\d\+? years(?: of)?)[^.\n]{0,30} experience (?:in|within) (?:the )?([\w-]+(?: [\w-]+)?) industry/i;
// Citées presque partout : elles disent peu de chose sur le métier.
const BANALES = new Set(['Git', 'Agile', 'Jira', 'CI/CD', 'Docker', 'Kubernetes', 'AWS', 'GCP', 'Azure']);

/** Sépare le demandé du souhaité, ligne par ligne puis par rubrique. */
function competencesCitees(titre: string, description: string): [Set<string>, Set<string>] {
  const demande = reperer(titre);
  const souhaite = new Set<string>();
  let dansSouhaite = false;
  const presentes = reperer(sansAccents(description));
  for (const ligne of description.split('\n')) {
    const plate = sansAccents(ligne);
    const rubrique = ligne.length < 70 && !ligne.endsWith('.');
    if (rubrique && SOUHAITE.test(plate)) dansSouhaite = true;
    else if (rubrique && RUBRIQUE.test(plate)) dansSouhaite = false;
    const liste = dansSouhaite || SOUHAITE.test(plate) ? souhaite : demande;
    for (const c of reperer(plate, presentes)) liste.add(c);
  }
  for (const c of demande) souhaite.delete(c);
  return [demande, souhaite];
}

const motifs = new Map<string, RegExp>();
/** Nombre de termes présents. Ils sont déjà sans accents ni majuscules. */
function contient(texte: string, termes: string[]): number {
  return termes.filter((t) => {
    if (!motifs.has(t)) motifs.set(t, new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`));
    return motifs.get(t)!.test(texte);
  }).length;
}

/** Nombre d'années demandé : le plus élevé parmi les mentions d'expérience. */
function anneesDemandees(description: string): number | null {
  const texte = sansAccents(description);
  let maximum: number | null = null;
  for (const m of texte.matchAll(ANNEES)) {
    const contexte = texte.slice(Math.max(0, m.index - 40), m.index) + m[0];
    const n = Number(m[1]);
    if (n <= 15 && /experien|minimum|at least|au moins|\+/i.test(contexte)) maximum = Math.max(maximum ?? 0, n);
  }
  return maximum;
}

/** Arrondi au nombre pair le plus proche, comme le calcul d'origine. */
function arrondir(v: number): number {
  const net = Math.round(v * 1e9) / 1e9; // 10,499999999 vient du calcul, pas de la note.
  const bas = Math.floor(net);
  return net - bas === 0.5 ? bas + (bas % 2) : Math.round(net);
}

const ordre = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function noter(o: Pick<Offre, 'titre' | 'description' | 'eligible'>, profil: ProfilComplet): Score {
  const acquis = profil.competences;
  const connait = (c: string | undefined) => c !== undefined && Object.hasOwn(acquis, c);
  const [demande, souhaite] = competencesCitees(o.titre, o.description);
  const [titre, corps] = [normaliser(o.titre), normaliser(o.description)];
  const alertes: string[] = [];

  // Compétences, 40 points. Une technologie du titre est le cœur du poste : elle compte triple.
  const dansTitre = reperer(o.titre);
  const poids = new Map([...demande, ...souhaite].map((c) => [c, (demande.has(c) ? 1 : 0.4) * (BANALES.has(c) ? 0.3 : 1) * (dansTitre.has(c) ? 3 : 1)]));
  const valeur = (c: string) => (connait(c) ? 1 : connait(PROCHES[c]) ? 0.5 : 0);
  let [obtenu, possible] = [0, 0];
  for (const [c, p] of poids) [obtenu, possible] = [obtenu + p * valeur(c), possible + p];
  // Sous 4 compétences citées, l'annonce en dit trop peu pour donner le maximum.
  const competences = (40 * obtenu) / Math.max(possible, 4);

  // Missions, 20 points : l'intitulé d'abord, puis le vocabulaire de l'annonce.
  let [cible, missions] = ['', -1];
  for (const [nom, c] of Object.entries(profil.cibles)) {
    if (c.active === false) continue;
    const t = contient(titre, c.titres) ? 13 : contient(titre, c.titres_proches) ? 6 : 0;
    const note = t + Math.min(7, 1.4 * contient(corps, c.missions));
    if (note > missions) [cible, missions] = [nom, note];
  }

  // Expérience, 15 points. Un trop grand écart plafonne aussi le total : de bonnes
  // compétences ne compensent pas un poste de responsable.
  let [experience, plafond] = [10, 100];
  const ans = anneesDemandees(o.description);
  if (ans !== null) {
    const ecart = ans - profil.annees_experience;
    experience = ecart <= 0 ? 15 : ecart === 1 ? 11 : ecart <= 3 ? 6 : 0;
    if (ecart > 0) alertes.push(`${ans} ans d'expérience demandés`);
    if (ecart >= 3) plafond = ecart <= 4 ? 70 : 55;
  }
  if (JUNIOR.test(titre)) experience = Math.max(experience, 13);
  else if (DIRIGEANT.test(titre)) {
    [experience, plafond] = [Math.min(experience, 2), Math.min(plafond, 55)];
    alertes.push("Poste de responsable ou d'expert");
  } else if (SENIOR.test(titre)) {
    [experience, plafond] = [Math.min(experience, 5), Math.min(plafond, 70)];
    alertes.push('Poste de niveau senior');
  }
  if (STAGE.test(titre)) {
    experience = Math.min(experience, 3);
    alertes.push('Stage ou alternance');
  }

  // Lieu, 15 points.
  let lieu = { oui: 15, inconnu: 7, non: 0 }[o.eligible];
  if (o.eligible === 'inconnu') alertes.push('Pays accepté non précisé');
  const restriction = RESTRICTION.exec(o.description)?.[0];
  if (restriction && !/africa|madagascar|worldwide|anywhere/i.test(restriction)) {
    lieu = Math.min(lieu, 3);
    alertes.push(`Restriction possible : « ${restriction.slice(0, 110).trim()} »`);
  } else if (o.eligible !== 'non' && TITRE_RESTREINT.test(o.titre)) {
    lieu = Math.min(lieu, 3);
    alertes.push('Le titre mentionne une zone géographique : à vérifier');
  }

  // Langue, 10 points.
  const l = langue(o.description);
  let noteLangue = l === 'fr' ? 10 : l === 'en' ? 7 : l === '?' ? 5 : 0;
  if (l === 'en' && /(?:fluent|native|excellent|c1|c2)[^.\n]{0,25}english|english[^.\n]{0,25}(?:fluent|native|c1|c2)/i.test(o.description)) {
    noteLangue = 4;
    alertes.push('Anglais courant demandé');
  }
  if (!['fr', 'en', '?'].includes(l)) {
    plafond = Math.min(plafond, 40);
    alertes.push(`Annonce rédigée dans une autre langue (${l})`);
  }

  // Nature de l'offre.
  if (TACHE_IA.test(o.description) || TACHE_IA.test(o.titre)) {
    plafond = Math.min(plafond, 45);
    alertes.unshift('Mission à la tâche pour entraîner une IA, pas un vrai poste');
  }
  if (PAIEMENT.test(o.description)) {
    plafond = Math.min(plafond, 20);
    alertes.unshift("Attention : l'annonce parle d'un paiement à faire par le candidat");
  }
  const secteur = SECTEUR.exec(o.description)?.[1];
  if (secteur && !/software|tech|\bit\b|data/i.test(secteur)) {
    plafond = Math.min(plafond, 60);
    alertes.push(`Expérience du secteur demandée : ${secteur}`);
  }

  // Le métier ne correspond à aucune cible : le reste ne doit pas compenser.
  const part = (v: number) => arrondir(missions < 6 ? v * 0.7 : v);
  const detail = { competences: part(competences), missions: part(missions), experience: part(experience), lieu: part(lieu), langue: part(noteLangue) };
  const somme = Object.values(detail).reduce((a, b) => a + b, 0);
  // Une réalisation concrète passe avant une compétence seulement citée dans un CV.
  const citee = (c: string) => Number(connait(c) && acquis[c].includes('cité'));
  const tri = [...poids.keys()].sort((a, b) => poids.get(b)! - poids.get(a)! || citee(a) - citee(b) || ordre(a, b));
  return {
    total: Math.min(somme, plafond),
    plafond: plafond < 100 ? plafond : null,
    cible,
    cv: profil.cibles[cible]?.cv ?? '',
    detail,
    atouts: tri.filter(connait).map((c) => ({ competence: c, preuve: acquis[c], demande: demande.has(c) })),
    manques: tri.filter((c) => !connait(c)).map((c) => ({ competence: c, proche: valeur(c) ? PROCHES[c] : null, demande: demande.has(c) })),
    alertes,
  };
}
