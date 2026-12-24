// Fonctions sans écran ni réseau, testées par `npm test`.
import type { Candidature, Etat, Filtres, Liste, Mesure, Offre } from './types';

const SEMAINE = 7 * 24 * 3600 * 1000;

/** En UTC, comme les dates stockées : à Antananarivo, « 27 décembre 23:59 UTC » deviendrait le 28. */
export function jour(date: string): string {
  return new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function lieu(o: Pick<Offre, 'lieu' | 'eligible'>): string {
  const n = o.lieu.split(', ').length;
  return o.eligible === 'oui' && n > 4 ? `${n} pays ou zones, dont Madagascar` : o.lieu;
}

const CONTRATS: Record<string, string> = {
  'full time': 'Temps plein', 'part time': 'Temps partiel', contractor: 'Indépendant', contract: 'Contrat',
  freelance: 'Indépendant', intern: 'Stage', internship: 'Stage',
};
export function contrat(c: string): string {
  return CONTRATS[c.toLowerCase().replace(/[-_]/g, ' ')] ?? c;
}

/** Distingue la date écrite dans l'annonce de la date de retrait fixée par le site. */
export function echeance(o: Pick<Offre, 'date_limite' | 'fin_annonce'>): string {
  if (o.date_limite) return `Candidature avant le ${jour(o.date_limite)}`;
  return o.fin_annonce ? `Fin de l'annonce le ${jour(o.fin_annonce)}` : 'Échéance non indiquée';
}

export function ilYA(date: string, maintenant = Date.now()): string {
  const min = Math.floor((maintenant - Date.parse(date)) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 24 * 60) return `il y a ${Math.floor(min / 60)} h`;
  const j = Math.floor(min / 1440);
  return `il y a ${j} jour${j > 1 ? 's' : ''}`;
}

/** Calculé sur le téléphone : une offre expirée disparaît même sans réseau. */
export function choisir(offres: Offre[], aNoter: number[], liste: Liste, maintenant = Date.now()): Offre[] {
  const ouvertes = offres.filter((o) => !o.echeance || Date.parse(o.echeance) >= maintenant);
  switch (liste) {
    case 'nouvelles':
      return ouvertes.filter((o) => o.publiee_le && Date.parse(o.publiee_le) >= maintenant - SEMAINE);
    case 'expirent':
      return ouvertes.filter((o) => o.echeance && Date.parse(o.echeance) <= maintenant + SEMAINE);
    case 'a_verifier':
      // Les offres à compléter d'abord : elles attendent une action.
      return ouvertes.filter((o) => !o.publiee_le || o.eligible === 'inconnu').sort((a, b) => Number(incomplete(b)) - Number(incomplete(a)));
    case 'a_noter': {
      // Dans l'ordre préparé, qui ne suit pas le score.
      const parId = new Map(ouvertes.map((o) => [o.id, o]));
      return aNoter.flatMap((id) => parId.get(id) ?? []);
    }
    default:
      return ouvertes;
  }
}

/** Offres rangées de la meilleure à la moins bonne : combien des 10 premières conviennent vraiment ? */
export function mesurer(offres: Pick<Offre, 'pertinente'>[]): Mesure {
  const compter = (l: typeof offres, v: boolean | null) => l.filter((o) => o.pertinente === v).length;
  const haut = offres.slice(0, 10);
  return {
    total: offres.length, notees: offres.length - compter(offres, null), pertinentes: compter(offres, true),
    haut_pertinentes: compter(haut, true), haut_non_notees: compter(haut, null),
  };
}

/** Offre reçue par mail : l'annonce reste à coller, son score ne veut encore rien dire. */
export const incomplete = (o: Pick<Offre, 'description'>) => !o.description;

export function filtrer(offres: Offre[], f: Filtres): Offre[] {
  return offres.filter(
    (o) =>
      (incomplete(o) || o.score.total >= f.score) &&
      (!f.cible || o.score.cible === f.cible) &&
      (!f.source || o.liens.some((l) => l.source === f.source)),
  );
}

/** « 24/12/2026 » devient « 2026-12-24 ». Rend null si la date n'existe pas. */
export function lireDate(texte: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(texte.trim());
  if (!m) return null;
  const [j, mois, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, mois - 1, j));
  return d.getUTCDate() === j && d.getUTCMonth() === mois - 1 ? d.toISOString().slice(0, 10) : null;
}

export const ETATS: [Etat, string][] = [
  ['a_postuler', 'À postuler'], ['envoyee', 'Envoyée'], ['relance', 'Relancée'], ['entretien', 'Entretien'], ['refus', 'Refusée'], ['acceptee', 'Acceptée'],
];
export const nomEtat = (e: Etat) => ETATS.find(([x]) => x === e)![1];

export const aRelancer = (c: Pick<Candidature, 'etat' | 'relance_le'>, maintenant = Date.now()) =>
  c.etat === 'envoyee' && !!c.relance_le && Date.parse(c.relance_le) <= maintenant;

/** Groupes du suivi, dans l'ordre où ils demandent une action. Une candidature n'apparaît qu'une fois. */
export function grouper(candidatures: Candidature[], maintenant = Date.now()): [string, Candidature[]][] {
  const urgentes = candidatures.filter((c) => aRelancer(c, maintenant));
  const autres = candidatures.filter((c) => !urgentes.includes(c));
  const ordre: Etat[] = ['a_postuler', 'entretien', 'envoyee', 'relance', 'acceptee', 'refus'];
  const groupes: [string, Candidature[]][] = [['À relancer', urgentes], ...ordre.map((e): [string, Candidature[]] => [nomEtat(e), autres.filter((c) => c.etat === e)])];
  return groupes.filter(([, l]) => l.length);
}

/** Paragraphes retirés et ajoutés entre deux textes, dans l'ordre de lecture. */
export function comparer(avant: string, apres: string): { avant: string[]; apres: string[] } {
  const couper = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);
  const [a, b] = [couper(avant), couper(apres)];
  const commun = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) commun[i][j] = a[i] === b[j] ? commun[i + 1][j + 1] + 1 : Math.max(commun[i + 1][j], commun[i][j + 1]);
  const r = { avant: [] as string[], apres: [] as string[] };
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) [i, j] = [i + 1, j + 1];
    else if (j >= b.length || (i < a.length && commun[i + 1][j] >= commun[i][j + 1])) r.avant.push(a[i++]);
    else r.apres.push(b[j++]);
  }
  return r;
}

/** Ouvre l'application mail du téléphone, sans pièce jointe : ce lien ne le permet pas. */
export const lienMail = (a: string, objet: string, corps: string) =>
  `mailto:${encodeURIComponent(a).replace('%40', '@')}?subject=${encodeURIComponent(objet)}&body=${encodeURIComponent(corps.replace(/\r?\n/g, '\r\n'))}`;

/** Ce qu'on peut tirer d'un partage ou d'un copier-coller : un lien, parfois l'entreprise, parfois toute l'annonce. */
export function lirePartage(recu: string): { url: string; entreprise: string; titre: string; texte: string } {
  const url = (/https?:\/\/[^\s<>"]+/i.exec(recu)?.[0] ?? '').replace(/[).,;]+$/, '');
  const reste = recu.replace(/https?:\/\/[^\s<>"]+/gi, ' ').trim();
  if (reste.length > 300) return { url: adresseAnnonce(url), entreprise: '', titre: '', texte: reste };
  const phrase = reste.replace(/\s+/g, ' ').replace(/[\s:]+$/, '');
  // LinkedIn : « Check out this job at Acme », « Découvrez cette offre chez Acme ».
  const chez = /^(?:check out|see|look at|d[ée]couvrez|d[ée]couvre|regarde[zr]?|voici)\b.*?\b(?:at|chez)\s+(.{2,100})$/i.exec(phrase);
  const accroche = /^(?:check out|see|look at|d[ée]couvr|regarde|voici)/i.test(phrase);
  return { url: adresseAnnonce(url), entreprise: chez?.[1] ?? '', titre: accroche || phrase.length < 2 ? '' : phrase.slice(0, 200), texte: '' };
}

/** Retire des liens LinkedIn et Indeed ce qui identifie la personne qui partage. */
function adresseAnnonce(url: string): string {
  const linkedin = /^https:\/\/(?:[\w-]+\.)?linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[^/?]*-)?(\d{6,})/i.exec(url);
  if (linkedin) return `https://www.linkedin.com/jobs/view/${linkedin[1]}/`;
  const indeed = /^(https:\/\/(?:[\w-]+\.)?indeed\.com)\/[^?]*\?(?:.*&)?jk=(\w{8,32})/i.exec(url);
  return indeed ? `${indeed[1]}/viewjob?jk=${indeed[2]}` : url;
}

export const lienSur = (url: string) => /^https?:\/\//i.test(url);
export const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
