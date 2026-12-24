import { useState } from 'react';

import { Bandeau, Bouton, Carte, PageDefilante, Texte, Titre } from '@/composants';
import { useDonnees } from '@/donnees';
import { choisirSauvegarde } from '@/fichiers';

/** Premier démarrage. Dès qu'un profil existe, les offres remplacent cet écran. */
export default function Demarrage() {
  const { importer, commencerSansFichier, erreur: panne } = useDonnees();
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const lancer = async (travail: () => Promise<unknown>) => {
    setErreur(null);
    setOccupe(true);
    try {
      await travail();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  };
  const reprendre = async () => {
    const texte = await choisirSauvegarde();
    if (texte !== null) await importer(texte);
  };
  return (
    <PageDefilante>
      <Texte>Cette application cherche les offres, les note selon ton profil et garde tes candidatures, directement sur ton téléphone.</Texte>
      {(erreur ?? panne) && <Bandeau>{(erreur ?? panne)!}</Bandeau>}
      <Carte style={{ gap: 12 }}>
        <Titre>Reprendre mes données</Titre>
        <Texte>Choisis le fichier « mes-donnees-emploi.json », par exemple dans Google Drive. Il contient ton profil, tes CV, tes offres et tes notes.</Texte>
        <Bouton principal titre={occupe ? 'Préparation…' : 'Choisir le fichier'} occupe={occupe} onPress={() => lancer(reprendre)} />
      </Carte>
      <Carte style={{ gap: 12 }}>
        <Titre>Commencer sans fichier</Titre>
        <Texte couleur="doux">L'application démarre avec un profil d'exemple, que tu modifies ensuite dans « Mon profil ».</Texte>
        <Bouton titre="Utiliser le profil d'exemple" inactif={occupe} onPress={() => lancer(commencerSansFichier)} />
      </Carte>
    </PageDefilante>
  );
}
