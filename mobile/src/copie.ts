// Échange avec le PC sans écran : utilisé par l'application ouverte et par la vérification en arrière-plan.
import { appel, ErreurApi } from './api';
import * as base from './base';
import type { Connexion, Mesure, Synchro } from './types';

/** Rend le résultat du tri après la dernière note envoyée. */
export async function envoyerNotes(c: Connexion): Promise<Mesure | undefined> {
  let mesure: Mesure | undefined;
  for (const a of await base.lireAttente()) {
    try {
      mesure = await appel<Mesure>(c, `/api/offres/${a.offre_id}/retour`, { corps: { pertinente: a.pertinente === null ? null : !!a.pertinente } });
    } catch (e) {
      if (!(e instanceof ErreurApi && e.statut === 404)) throw e; // 404 : l'offre n'existe plus, la note non plus.
    }
    await base.retirerAttente(a);
  }
  return mesure;
}

export async function telechargerCopie(c: Connexion): Promise<Synchro> {
  await envoyerNotes(c);
  const s = await appel<Synchro>(c, '/api/synchro', { delai: 30000 });
  // Une note donnée pendant le téléchargement est plus récente que la réponse du PC.
  const attente = new Map((await base.lireAttente()).map((a) => [a.offre_id, a.pertinente === null ? null : !!a.pertinente]));
  s.offres = s.offres.map((o) => (attente.has(o.id) ? { ...o, pertinente: attente.get(o.id)! } : o));
  await base.ecrireSynchro(s);
  return s;
}
