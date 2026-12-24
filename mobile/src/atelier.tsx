// Ce que partagent l'atelier et l'écran d'envoi.
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Bouton } from './composants';
import { useDonnees } from './donnees';
import type { Atelier } from './types';

export const CLAUDE = 240_000; // Claude met souvent 20 à 60 secondes à rédiger.

export function useAtelier(id: number) {
  const { candidature } = useDonnees();
  const [atelier, setAtelier] = useState<Atelier | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  /** Une action à la fois. Rend null si elle échoue, après avoir affiché pourquoi. */
  const agir = useCallback(
    async (nom: string, chemin: string, corps: unknown = {}, methode?: string, delai?: number): Promise<Atelier | null> => {
      setOccupe(nom);
      setErreur(null);
      try {
        const a = await candidature(id, chemin, { corps, methode, delai });
        setAtelier(a);
        return a;
      } catch (e) {
        setErreur(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setOccupe(null);
      }
    },
    [candidature, id],
  );

  // À chaque retour sur l'écran : les textes ou l'envoi ont pu changer ailleurs.
  const recharger = useCallback(async (garderErreur = false) => {
    try {
      setAtelier(await candidature(id));
      if (!garderErreur) setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, [candidature, id]);
  useFocusEffect(useCallback(() => { recharger(); }, [recharger]));

  return { atelier, erreur, setErreur, occupe, agir, recharger };
}

export function BoutonCopier({ titre, texte }: { titre: string; texte: string }) {
  const [copie, setCopie] = useState(false);
  const copier = async () => {
    setCopie(await Clipboard.setStringAsync(texte).catch(() => false));
    setTimeout(() => setCopie(false), 2500);
  };
  return <Bouton titre={copie ? 'Copié' : titre} onPress={copier} />;
}
