import Constants from 'expo-constants';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { appel, ErreurApi } from './api';
import * as base from './base';
import { choisir, filtrer } from './format';
import type { Atelier, Candidature, Connexion, Filtres, Liste, Offre, Score, Synchro } from './types';

/** Modifications du profil pas encore enregistrées : gardées si l'on quitte l'écran. */
export type Brouillon = { annees: number; competences: Record<string, string>; cibles: string[] };
export type NouvelleOffre = { titre: string; entreprise: string; url: string; lieu: string; texte: string; publiee_le?: string; fin_annonce?: string };
type OptionsAppel = Parameters<typeof appel>[2];
type Activite = 'synchro' | 'collecte' | 'score' | null;

type Donnees = {
  pret: boolean;
  connexion: Connexion | null;
  synchro: Synchro | null;
  activite: Activite;
  erreur: string | null;
  filtres: Filtres;
  setFiltres: (f: Filtres) => void;
  brouillon: Brouillon | null;
  setBrouillon: (b: Brouillon | null) => void;
  synchroniser: () => Promise<void>;
  collecter: () => Promise<void>;
  connecter: (c: Connexion) => Promise<void>;
  noterOffre: (id: number, pertinente: boolean | null) => Promise<void>;
  ajouterOffre: (o: NouvelleOffre) => Promise<{ id: number; score: Score }>;
  enregistrerProfil: (b: Brouillon) => Promise<void>;
  candidature: <T = Atelier>(id: number, chemin?: string, options?: OptionsAppel) => Promise<T>;
  retirerCandidature: (id: number) => Promise<void>;
};

const Contexte = createContext<Donnees | null>(null);

export function useDonnees(): Donnees {
  const d = useContext(Contexte);
  if (!d) throw new Error('useDonnees hors de FournisseurDonnees');
  return d;
}

/** Pendant le développement, le PC qui sert l'application est aussi celui qui sert les offres. */
export function adresseProbable(): string {
  const hote = Platform.OS === 'web' ? 'localhost' : Constants.expoConfig?.hostUri?.split(':')[0];
  return hote ? `${hote}:8010` : '';
}

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function envoyerNotes(c: Connexion) {
  for (const a of await base.lireAttente()) {
    try {
      await appel(c, `/api/offres/${a.offre_id}/retour`, { corps: { pertinente: a.pertinente === null ? null : !!a.pertinente } });
    } catch (e) {
      if (!(e instanceof ErreurApi && e.statut === 404)) throw e; // 404 : l'offre n'existe plus, la note non plus.
    }
    await base.retirerAttente(a);
  }
}

export function FournisseurDonnees({ children }: { children: ReactNode }) {
  const [pret, setPret] = useState(false);
  const [connexion, setConnexion] = useState<Connexion | null>(null);
  const [synchro, setSynchro] = useState<Synchro | null>(null);
  const [activite, setActivite] = useState<Activite>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [filtres, setFiltres] = useState<Filtres>({ score: 50, cible: null, source: null });
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const derniere = useRef(0);

  // Une opération réseau à la fois : une synchronisation ne peut pas écraser une note en cours d'envoi.
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const enFile = useCallback(<T,>(travail: () => Promise<T>): Promise<T> => {
    const suite = file.current.then(travail, travail);
    file.current = suite.catch(() => undefined);
    return suite;
  }, []);

  const telecharger = useCallback(async (c: Connexion) => {
    derniere.current = Date.now();
    await envoyerNotes(c);
    const s = await appel<Synchro>(c, '/api/synchro', { delai: 30000 });
    // Une note donnée pendant le téléchargement est plus récente que la réponse du PC.
    const attente = new Map((await base.lireAttente()).map((a) => [a.offre_id, a.pertinente === null ? null : !!a.pertinente]));
    s.offres = s.offres.map((o) => (attente.has(o.id) ? { ...o, pertinente: attente.get(o.id)! } : o));
    await base.ecrireSynchro(s);
    setSynchro(s);
  }, []);

  const suivre = useCallback(
    async (nom: Activite, travail: () => Promise<void>) => {
      setActivite(nom);
      setErreur(null);
      try {
        await enFile(travail);
      } catch (e) {
        setErreur(message(e));
      } finally {
        setActivite(null);
      }
    },
    [enFile],
  );

  /** Collecte et calcul des scores se font sur le PC : attendre la fin, puis télécharger. */
  const attendreLePc = useCallback(
    async (c: Connexion) => {
      const fin = Date.now() + 5 * 60000;
      while ((await appel<{ en_cours: boolean }>(c, '/api/etat')).en_cours) {
        if (Date.now() > fin) throw new Error("Le PC travaille depuis plus de 5 minutes. Tire la liste vers le bas pour vérifier plus tard.");
        await attendre(2000);
      }
      await telecharger(c);
    },
    [telecharger],
  );

  const synchroniser = useCallback(async () => {
    if (connexion) await suivre('synchro', () => telecharger(connexion));
  }, [connexion, suivre, telecharger]);

  const collecter = useCallback(async () => {
    if (!connexion) return;
    await suivre('collecte', async () => {
      try {
        await appel(connexion, '/api/collecte', { corps: {} });
      } catch (e) {
        if (!(e instanceof ErreurApi && e.statut === 409)) throw e; // 409 : déjà en cours, il suffit d'attendre.
      }
      await attendreLePc(connexion);
    });
  }, [connexion, suivre, attendreLePc]);

  const connecter = useCallback(
    async (c: Connexion) => {
      await enFile(() => telecharger(c)); // Lève une erreur si l'adresse ou le code est faux : rien n'est enregistré.
      await base.ecrireConnexion(c);
      setConnexion(c);
      setErreur(null);
    },
    [enFile, telecharger],
  );

  const noterOffre = useCallback(
    async (id: number, pertinente: boolean | null) => {
      setSynchro((s) => s && { ...s, offres: s.offres.map((o) => (o.id === id ? { ...o, pertinente } : o)) });
      try {
        await base.mettreEnAttente(id, pertinente);
      } catch (e) {
        setErreur(message(e));
        return;
      }
      if (connexion) await enFile(() => envoyerNotes(connexion)).catch(() => undefined); // Hors connexion : envoyée plus tard.
    },
    [connexion, enFile],
  );

  const ajouterOffre = useCallback(
    async (o: NouvelleOffre) => {
      if (!connexion) throw new Error('Connecte d’abord ton PC.');
      return enFile(async () => {
        const r = await appel<{ id: number; score: Score }>(connexion, '/api/offres', { corps: o });
        await telecharger(connexion);
        return r;
      });
    },
    [connexion, enFile, telecharger],
  );

  const enregistrerProfil = useCallback(
    async (b: Brouillon) => {
      if (!connexion) throw new Error('Connecte d’abord ton PC.');
      setActivite('score');
      try {
        await enFile(async () => {
          await appel(connexion, '/api/profil', {
            methode: 'PUT',
            corps: { annees_experience: b.annees, competences: b.competences, cibles: b.cibles },
          });
          await attendreLePc(connexion);
        });
        setBrouillon(null);
      } finally {
        setActivite(null);
      }
    },
    [connexion, enFile, attendreLePc],
  );

  const garderCandidatures = useCallback(async (changer: (c: Candidature[]) => Candidature[]) => {
    const s = await base.lireSynchro();
    if (!s) return;
    const candidatures = changer(s.candidatures);
    await base.ecrireCandidatures(candidatures);
    setSynchro((x) => x && { ...x, candidatures });
  }, []);

  /** Hors de la file : une réponse de Claude peut prendre une minute et ne doit pas retenir les notes. */
  const candidature = useCallback(
    async <T = Atelier,>(id: number, chemin = '', options?: OptionsAppel): Promise<T> => {
      if (!connexion) throw new Error('Connecte d’abord ton PC.');
      const r = await appel<T | Atelier>(connexion, `/api/candidatures/${id}${chemin}`, options);
      if (r && typeof r === 'object' && 'versions' in r) {
        const { candidature: c, offre, versions } = r;
        const { objet = null, mail = null, lettre = null } = versions[0] ?? {};
        await enFile(() => garderCandidatures((l) => [...(c ? [{ ...c, titre: offre.titre, entreprise: offre.entreprise, objet, mail, lettre }] : []), ...l.filter((x) => x.offre_id !== id)]));
      }
      return r as T;
    },
    [connexion, enFile, garderCandidatures],
  );

  const retirerCandidature = useCallback(
    async (id: number) => {
      await candidature<unknown>(id, '', { methode: 'DELETE' });
      await enFile(() => garderCandidatures((l) => l.filter((x) => x.offre_id !== id)));
    },
    [candidature, enFile, garderCandidatures],
  );

  // Au démarrage : la copie locale d'abord, le réseau ensuite.
  useEffect(() => {
    (async () => {
      try {
        const [c, s] = [await base.lireConnexion(), await base.lireSynchro()];
        setSynchro(s);
        setConnexion(c ?? (Platform.OS === 'web' ? { adresse: adresseProbable(), code: '' } : null));
      } catch (e) {
        setErreur(message(e));
      } finally {
        setPret(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!pret || !connexion) return;
    if (!derniere.current) synchroniser();
    const abonnement = AppState.addEventListener('change', (etat) => {
      if (etat === 'active' && Date.now() - derniere.current > 5 * 60000) synchroniser();
    });
    return () => abonnement.remove();
  }, [pret, connexion, synchroniser]);

  const valeur = useMemo(
    () => ({ pret, connexion, synchro, activite, erreur, filtres, setFiltres, brouillon, setBrouillon, synchroniser, collecter, connecter, noterOffre, ajouterOffre, enregistrerProfil, candidature, retirerCandidature }),
    [pret, connexion, synchro, activite, erreur, filtres, brouillon, synchroniser, collecter, connecter, noterOffre, ajouterOffre, enregistrerProfil, candidature, retirerCandidature],
  );
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

/** Offres d'un onglet, avec le nombre écarté par les filtres. « À noter » n'est jamais filtré. */
export function useListe(liste: Liste): { visibles: Offre[]; masquees: number } {
  const { synchro, filtres } = useDonnees();
  return useMemo(() => {
    const toutes = synchro ? choisir(synchro.offres, synchro.a_noter, liste) : [];
    const visibles = liste === 'a_noter' ? toutes : filtrer(toutes, filtres);
    return { visibles, masquees: toutes.length - visibles.length };
  }, [synchro, filtres, liste]);
}
