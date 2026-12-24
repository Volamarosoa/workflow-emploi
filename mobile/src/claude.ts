// Relie les écrans à Claude : clé, plafond, appel, puis rangement de la réponse.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { ecrireCle, effacerCle, lireCle } from './cle';
import { useDonnees } from './donnees';
import { appeler, depense, ErreurClaude, noterDepense, verifierCle, verifierPlafond, type Demande } from './local/claude.ts';
import type { Base } from './local/moteur.ts';

type Modifier = ReturnType<typeof useDonnees>['modifier'];
let enCours = false;

/** Claude répond hors de la file des écritures : pendant ce temps, le reste de l'application fonctionne. */
export async function interroger<T>(modifier: Modifier, preparer: (cx: Base) => Promise<Demande>, ranger: (cx: Base, reponse: T) => Promise<unknown>): Promise<void> {
  if (enCours) throw new ErreurClaude('Claude prépare déjà une réponse. Elle sera enregistrée : rouvre cet écran dans un instant.');
  enCours = true;
  try {
    const cle = await lireCle();
    if (!cle) throw new ErreurClaude('Ajoute d’abord ta clé Claude dans « Mon profil ».');
    const demande = await modifier(async (cx) => {
      await verifierPlafond(cx);
      return preparer(cx);
    });
    const reponse = await appeler<T>(cle, demande, (dollars) => modifier((cx) => noterDepense(cx, dollars)));
    await modifier((cx) => ranger(cx, reponse));
  } finally {
    enCours = false;
  }
}

/** `relie` vaut null tant que le téléphone n'a pas répondu. */
export function useClaude() {
  const { modifier } = useDonnees();
  const [relie, setRelie] = useState<boolean | null>(null);
  const [depenses, setDepenses] = useState(0);
  const relire = useCallback(async () => {
    setRelie(!!(await lireCle().catch(() => null)));
    setDepenses(await modifier(depense));
  }, [modifier]);
  useFocusEffect(useCallback(() => { relire().catch(() => setRelie(false)); }, [relire]));
  const relier = async (saisie: string) => {
    const cle = saisie.trim();
    if (!/^sk-ant-\S{20,}$/.test(cle)) throw new Error('Une clé Claude commence par « sk-ant- ». Copie-la entière depuis ta console Claude.');
    await verifierCle(cle);
    await ecrireCle(cle);
    await relire();
  };
  const oublier = async () => {
    await effacerCle();
    await relire();
  };
  return { relie, depenses, relier, oublier };
}
