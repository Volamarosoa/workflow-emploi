import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { base } from './base';
import { choisir, filtrer, mesurer } from './format';
import { suivi } from './local/candidature.ts';
import { ajouter, dejaLu, derniereCollecte, ecrireInfo, lireSauvegarde, modifierProfil, noterManquantes, ranger, restaurer, retour, sauvegarder, synchro as lireSynchro, type Base, type NouvelleOffre, type Reglage } from './local/moteur.ts';
import profilExemple from './local/profil.exemple.json';
import { chercher } from './local/sources.ts';
import { programmer } from './notifications';
import type { Filtres, Liste, Mesure, Offre, Synchro } from './types';

type Activite = 'collecte' | 'score' | null;

type Donnees = {
  pret: boolean;
  /** null : premier démarrage, l'application n'a pas encore de profil. */
  synchro: Synchro | null;
  activite: Activite;
  erreur: string | null;
  filtres: Filtres;
  setFiltres: (f: Filtres) => void;
  /** Modifications du profil pas encore enregistrées : gardées si l'on quitte l'écran. */
  brouillon: Reglage | null;
  setBrouillon: (b: Reglage | null) => void;
  collecter: () => Promise<void>;
  importer: (texte: string) => Promise<void>;
  commencerSansFichier: () => Promise<void>;
  exporter: () => Promise<string>;
  noterOffre: (id: number, pertinente: boolean | null) => Promise<void>;
  ajouterOffre: (o: NouvelleOffre) => Promise<number>;
  enregistrerProfil: (b: Reglage) => Promise<void>;
  /** Modifie la base, puis met les écrans à jour. */
  modifier: <T>(travail: (cx: Base) => Promise<T>, quoi?: 'candidatures' | 'tout') => Promise<T>;
};

const Contexte = createContext<Donnees | null>(null);

export function useDonnees(): Donnees {
  const d = useContext(Contexte);
  if (!d) throw new Error('useDonnees hors de FournisseurDonnees');
  return d;
}

const HEURE = 3600 * 1000;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function FournisseurDonnees({ children }: { children: ReactNode }) {
  const [pret, setPret] = useState(false);
  const [synchro, setSynchro] = useState<Synchro | null>(null);
  const [activite, setActivite] = useState<Activite>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [filtres, setFiltres] = useState<Filtres>({ score: 50, cible: null, source: null });
  const [brouillon, setBrouillon] = useState<Reglage | null>(null);
  const essai = useRef(0);
  const enCours = useRef(false);

  // Une écriture à la fois : une transaction ne peut pas contenir par erreur l'action d'un autre écran.
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const enFile = useCallback(<T,>(travail: (cx: Base) => Promise<T>): Promise<T> => {
    const suite = file.current.then(async () => travail(await base()));
    file.current = suite.catch(() => undefined);
    return suite;
  }, []);

  const modifier = useCallback(
    <T,>(travail: (cx: Base) => Promise<T>, quoi: 'candidatures' | 'tout' = 'candidatures'): Promise<T> =>
      enFile(async (cx) => {
        const r = await travail(cx);
        if (quoi === 'tout') setSynchro(await lireSynchro(cx));
        else {
          const candidatures = await suivi(cx);
          setSynchro((s) => s && { ...s, candidatures });
        }
        return r;
      }),
    [enFile],
  );

  const collecter = useCallback(async () => {
    if (enCours.current) return;
    enCours.current = true;
    essai.current = Date.now();
    setActivite('collecte');
    setErreur(null);
    try {
      // Les sites répondent hors de la file : pendant ce temps, tu peux continuer à noter et à écrire.
      const resultats = await chercher(await enFile(dejaLu));
      await modifier((cx) => ranger(cx, resultats), 'tout');
      const enPanne = resultats.filter((r) => r.erreur).map((r) => r.source);
      if (enPanne.length === resultats.length) setErreur("Aucun site d'offres ne répond. Vérifie ta connexion à Internet.");
    } catch (e) {
      setErreur(message(e));
    } finally {
      enCours.current = false;
      setActivite(null);
    }
  }, [enFile, modifier]);

  const importer = useCallback(
    async (texte: string) => {
      const s = lireSauvegarde(texte);
      await modifier((cx) => restaurer(cx, s), 'tout');
      setBrouillon(null);
      setErreur(null);
    },
    [modifier],
  );

  const commencerSansFichier = useCallback(() => modifier(async (cx) => void (await ecrireInfo(cx, 'profil', profilExemple)), 'tout'), [modifier]);
  const exporter = useCallback(async () => JSON.stringify(await enFile(sauvegarder)), [enFile]);

  const noterOffre = useCallback(
    async (id: number, pertinente: boolean | null) => {
      setSynchro((s) => s && { ...s, offres: s.offres.map((o) => (o.id === id ? { ...o, pertinente } : o)) });
      await enFile((cx) => retour(cx, id, pertinente)).catch((e) => setErreur(`Note non enregistrée. ${message(e)}`));
    },
    [enFile],
  );

  const ajouterOffre = useCallback((o: NouvelleOffre) => modifier((cx) => ajouter(cx, o), 'tout'), [modifier]);

  const enregistrerProfil = useCallback(
    async (b: Reglage) => {
      setActivite('score');
      try {
        await modifier((cx) => modifierProfil(cx, b), 'tout');
        setBrouillon(null);
      } finally {
        setActivite(null);
      }
    },
    [modifier],
  );

  useEffect(() => {
    modifier(async (cx) => {
      // Un calcul interrompu la dernière fois reprend ici.
      if (await cx.getFirstAsync("SELECT 1 FROM info WHERE cle = 'profil'")) await noterManquantes(cx);
    }, 'tout')
      .catch((e) => setErreur(message(e)))
      .finally(() => setPret(true));
  }, [modifier]);

  // Deux recherches par jour, à l'ouverture de l'application.
  const pretAChercher = pret && !!synchro;
  useEffect(() => {
    if (!pretAChercher) return;
    const verifier = async () => {
      if (Date.now() - essai.current < HEURE / 4) return;
      const derniere = await enFile(derniereCollecte);
      if (!derniere || Date.now() - Date.parse(derniere) > 12 * HEURE) await collecter();
    };
    verifier().catch(() => undefined);
    const abonnement = AppState.addEventListener('change', (etat) => {
      if (etat !== 'active') return;
      // La recherche en arrière-plan a pu ajouter des offres.
      modifier(async () => undefined, 'tout').then(verifier).catch(() => undefined);
    });
    return () => abonnement.remove();
  }, [pretAChercher, collecter, enFile, modifier]);

  // Chaque changement d'offre ou de candidature déplace les rappels.
  useEffect(() => {
    if (synchro) programmer(synchro).catch(() => undefined);
  }, [synchro]);

  const valeur = useMemo(
    () => ({ pret, synchro, activite, erreur, filtres, setFiltres, brouillon, setBrouillon, collecter, importer, commencerSansFichier, exporter, noterOffre, ajouterOffre, enregistrerProfil, modifier }),
    [pret, synchro, activite, erreur, filtres, brouillon, collecter, importer, commencerSansFichier, exporter, noterOffre, ajouterOffre, enregistrerProfil, modifier],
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

/** Résultat du tri sur les offres à noter. */
export function useMesure(): Mesure {
  const { synchro } = useDonnees();
  return useMemo(() => {
    const ids = new Set(synchro?.a_noter);
    return mesurer(synchro?.offres.filter((o) => ids.has(o.id)) ?? []);
  }, [synchro]);
}
