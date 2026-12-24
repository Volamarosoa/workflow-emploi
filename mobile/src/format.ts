// Fonctions sans écran ni réseau, testées par `npm test`.
import type { Filtres, Liste, Offre } from './types';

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
      return ouvertes.filter((o) => !o.publiee_le || o.eligible === 'inconnu');
    case 'a_noter': {
      const ids = new Set(aNoter);
      return ouvertes.filter((o) => ids.has(o.id));
    }
    default:
      return ouvertes;
  }
}

export function filtrer(offres: Offre[], f: Filtres): Offre[] {
  return offres.filter(
    (o) =>
      o.score.total >= f.score &&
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

/** Accepte « 192.168.1.5 », « http://192.168.1.5:8010/ »… et rend « 192.168.1.5:8010 ». */
export function lireAdresse(texte: string): string | null {
  const m = /^(?:https?:\/\/)?([\w.-]+)(?::(\d{1,5}))?\/?$/i.exec(texte.trim());
  return m ? `${m[1]}:${m[2] ?? '8010'}` : null;
}

export const lienSur = (url: string) => /^https?:\/\//i.test(url);
export const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
