import type { Connexion } from './types';

export class ErreurApi extends Error {
  /** 0 : le PC n'a pas répondu. */
  constructor(message: string, readonly statut: number) {
    super(message);
  }
}

export async function appel<T>(c: Connexion, chemin: string, options: { methode?: string; corps?: unknown; delai?: number } = {}): Promise<T> {
  const arret = new AbortController();
  const minuterie = setTimeout(() => arret.abort(), options.delai ?? 15000);
  try {
    let reponse: Response;
    try {
      reponse = await fetch(`http://${c.adresse}${chemin}`, {
        method: options.methode ?? (options.corps === undefined ? 'GET' : 'POST'),
        headers: { ...(c.code ? { 'X-Code': c.code } : {}), ...(options.corps === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: options.corps === undefined ? undefined : JSON.stringify(options.corps),
        signal: arret.signal,
      });
    } catch {
      throw new ErreurApi('Ton PC ne répond pas. Vérifie que le serveur est lancé et que le téléphone est sur le même Wi-Fi.', 0);
    }
    const donnees = await reponse.json().catch(() => null);
    if (!reponse.ok) {
      const detail = donnees?.detail;
      throw new ErreurApi(typeof detail === 'string' ? detail : 'Vérifie les champs saisis.', reponse.status);
    }
    if (donnees === null) throw new ErreurApi('Réponse illisible : la connexion a été coupée.', 0);
    return donnees as T;
  } finally {
    clearTimeout(minuterie);
  }
}
