// Copie locale dans SQLite : tout reste consultable sans réseau.
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import type { Candidature, Connexion, Offre, Synchro } from './types';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS offre (id INTEGER PRIMARY KEY NOT NULL, rang INTEGER NOT NULL, donnees TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS info (cle TEXT PRIMARY KEY NOT NULL, valeur TEXT NOT NULL);
-- Notes données hors connexion, à envoyer au PC. pertinente NULL : note retirée.
CREATE TABLE IF NOT EXISTS retour_attente (offre_id INTEGER PRIMARY KEY NOT NULL, pertinente INTEGER);
`;

export type Attente = { offre_id: number; pertinente: number | null };
type Infos = Omit<Synchro, 'offres'>;

let ouverture: Promise<SQLiteDatabase> | null = null;
function base(): Promise<SQLiteDatabase> {
  ouverture ??= (async () => {
    const db = await openDatabaseAsync('emploi.db');
    await db.execAsync(SCHEMA);
    return db;
  })();
  ouverture.catch(() => (ouverture = null));
  return ouverture;
}

async function lireInfo<T>(cle: string): Promise<T | null> {
  const l = await (await base()).getFirstAsync<{ valeur: string }>('SELECT valeur FROM info WHERE cle = ?', cle);
  return l ? (JSON.parse(l.valeur) as T) : null;
}
const ecrireInfo = async (cle: string, valeur: unknown) =>
  (await base()).runAsync('INSERT OR REPLACE INTO info VALUES (?, ?)', cle, JSON.stringify(valeur));

export const lireConnexion = () => lireInfo<Connexion>('connexion');
export const ecrireConnexion = (c: Connexion) => ecrireInfo('connexion', c);

export const lireNotifications = async () => (await lireInfo<boolean>('notifications')) ?? false;
export const ecrireNotifications = (v: boolean) => ecrireInfo('notifications', v);

export async function lireSynchro(): Promise<Synchro | null> {
  const infos = await lireInfo<Infos>('synchro');
  if (!infos) return null;
  const lignes = await (await base()).getAllAsync<{ donnees: string }>('SELECT donnees FROM offre ORDER BY rang');
  // Une copie faite par une version précédente de l'application n'a pas de candidatures.
  return { ...infos, candidatures: infos.candidatures ?? [], services: infos.services ?? { claude: false, gmail: null, alertes: false, depense: 0, plafond: 0 }, offres: lignes.map((l) => JSON.parse(l.donnees) as Offre) };
}

export async function ecrireSynchro({ offres, ...infos }: Synchro): Promise<void> {
  const db = await base();
  // Tout ou rien : une coupure laisse l'ancienne copie intacte.
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM offre');
    const ajout = await db.prepareAsync('INSERT INTO offre VALUES (?, ?, ?)');
    try {
      for (const [rang, o] of offres.entries()) await ajout.executeAsync(o.id, rang, JSON.stringify(o));
    } finally {
      await ajout.finalizeAsync();
    }
    await ecrireInfo('synchro', infos);
  });
}

export async function ecrireCandidatures(candidatures: Candidature[]): Promise<void> {
  await (await base()).runAsync("UPDATE info SET valeur = json_set(valeur, '$.candidatures', json(?)) WHERE cle = 'synchro'", JSON.stringify(candidatures));
}

export async function lireAttente(): Promise<Attente[]> {
  return (await base()).getAllAsync<Attente>('SELECT offre_id, pertinente FROM retour_attente');
}
export async function mettreEnAttente(id: number, pertinente: boolean | null): Promise<void> {
  const db = await base();
  await db.runAsync('INSERT OR REPLACE INTO retour_attente VALUES (?, ?)', id, pertinente === null ? null : Number(pertinente));
  // La copie de l'offre aussi : la note reste visible si l'application redémarre sans réseau.
  await db.runAsync("UPDATE offre SET donnees = json_set(donnees, '$.pertinente', json(?)) WHERE id = ?", JSON.stringify(pertinente), id);
}
/** Garde la ligne si la note a changé pendant l'envoi. */
export async function retirerAttente(a: Attente): Promise<void> {
  await (await base()).runAsync('DELETE FROM retour_attente WHERE offre_id = ? AND pertinente IS ?', a.offre_id, a.pertinente);
}
