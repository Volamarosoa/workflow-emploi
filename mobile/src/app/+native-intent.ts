import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';

/** « Partager » depuis LinkedIn, Indeed ou le navigateur ouvre l'écran d'ajout, déjà rempli. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (new URL(path).hostname !== 'expo-sharing') return path;
    const recu = getSharedPayloads().map((p) => p.value).join('\n').slice(0, 50000);
    clearSharedPayloads();
    // `recu_le` change à chaque partage : la même offre partagée deux fois remplit deux fois le formulaire.
    return `/ajouter?recu_le=${Date.now()}&partage=${encodeURIComponent(recu)}`;
  } catch {
    return path;
  }
}
