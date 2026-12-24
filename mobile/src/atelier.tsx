// Ce que partagent l'écran de candidature et l'écran d'envoi.
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Bouton } from './composants';
import { useDonnees } from './donnees';
import { atelier as lireAtelier } from './local/candidature.ts';
import type { Base } from './local/moteur.ts';
import type { Atelier } from './types';

export function useAtelier(id: number) {
  const { modifier } = useDonnees();
  const [atelier, setAtelier] = useState<Atelier | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  /** Une action à la fois. Rend null si elle échoue, après avoir affiché pourquoi. */
  const agir = useCallback(
    async (nom: string, travail: (cx: Base) => Promise<unknown>): Promise<Atelier | null> => {
      setOccupe(nom);
      setErreur(null);
      try {
        const a = await modifier(async (cx) => {
          await travail(cx);
          return lireAtelier(cx, id);
        });
        setAtelier(a);
        return a;
      } catch (e) {
        setErreur(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setOccupe(null);
      }
    },
    [modifier, id],
  );

  // À chaque retour sur l'écran : les textes ou l'envoi ont pu changer ailleurs.
  const recharger = useCallback(() => agir('lecture', async () => undefined), [agir]);
  useFocusEffect(useCallback(() => { recharger(); }, [recharger]));

  return { atelier, erreur, setErreur, occupe, agir, recharger };
}

/** Referme la fiche, la candidature et l'envoi, puis montre l'onglet « Suivi ». */
export function versSuivi() {
  if (router.canDismiss()) router.dismissAll();
  router.navigate('/suivi');
}

export function BoutonCopier({ titre, texte }: { titre: string; texte: string }) {
  const [copie, setCopie] = useState(false);
  const copier = async () => {
    setCopie(await Clipboard.setStringAsync(texte).catch(() => false));
    setTimeout(() => setCopie(false), 2500);
  };
  return <Bouton titre={copie ? 'Copié' : titre} onPress={copier} />;
}
