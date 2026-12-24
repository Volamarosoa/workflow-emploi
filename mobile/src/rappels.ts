// Quoi rappeler, et quand. Sans écran ni téléphone, testé par `npm test`.
import type { Synchro } from './types';

export type Rappel = { quand: number; titre: string; texte: string; lien: string };

export const SCORE_PROCHE = 75;
const MAXIMUM = 40; // iOS n'en garde que 64, et au-delà personne ne les lit.

/** 9 h du matin, à l'heure du téléphone. */
function matin(date: string, decalage = 0): number {
  // Les échéances sont en UTC : c'est le jour écrit dans l'annonce qui compte.
  const d = new Date(date);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + decalage, 9).getTime();
}

export function rappels(s: Pick<Synchro, 'offres' | 'candidatures'>, maintenant = Date.now()): Rappel[] {
  const candidatures = new Map(s.candidatures.map((c) => [c.offre_id, c]));
  const l: Rappel[] = [];
  for (const c of s.candidatures) {
    if (c.etat === 'envoyee' && c.relance_le) l.push({ quand: matin(c.relance_le), titre: 'Candidature à relancer', texte: `${c.titre}, ${c.entreprise}`, lien: `/candidature/${c.offre_id}` });
  }
  for (const o of s.offres) {
    const c = candidatures.get(o.id);
    const suivie = c ? c.etat === 'a_postuler' : o.pertinente === true || (o.pertinente === null && o.score.total >= SCORE_PROCHE);
    if (suivie && o.echeance) l.push({ quand: matin(o.echeance, -1), titre: 'Dernier jour demain pour postuler', texte: `${o.titre}, ${o.entreprise}`, lien: `/offre/${o.id}` });
  }
  return l.filter((r) => r.quand > maintenant).sort((a, b) => a.quand - b.quand).slice(0, MAXIMUM);
}

/** Offres très proches du profil, absentes de la copie précédente. */
export function nouveautes(avant: Pick<Synchro, 'offres'> | null, apres: Pick<Synchro, 'offres'>, maintenant = Date.now()): Synchro['offres'] {
  if (!avant) return []; // Première copie : tout serait « nouveau ».
  const connues = new Set(avant.offres.map((o) => o.id));
  return apres.offres.filter((o) => !connues.has(o.id) && o.pertinente === null && o.score.total >= SCORE_PROCHE && (!o.echeance || Date.parse(o.echeance) > maintenant));
}
