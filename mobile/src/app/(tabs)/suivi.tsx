import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Bandeau, Bouton, Carte, PageDefilante, Texte, Titre } from '@/composants';
import { useDonnees } from '@/donnees';
import { aRelancer, grouper, jour } from '@/format';
import { changerEtat } from '@/local/candidature.ts';
import { EnTete } from '@/offres';
import type { Candidature } from '@/types';

function dates(c: Candidature): string {
  if (!c.envoyee_le) return c.mail ? 'Textes prêts à relire' : 'Textes à écrire';
  return `Envoyée le ${jour(c.envoyee_le)}${c.relance_le ? `. Relance à partir du ${jour(c.relance_le)}` : ''}`;
}

export default function Suivi() {
  const insets = useSafeAreaInsets();
  const { synchro, modifier } = useDonnees();
  const [erreur, setErreur] = useState<string | null>(null);
  const groupes = grouper(synchro?.candidatures ?? []);
  const relancer = (id: number) => modifier((cx) => changerEtat(cx, id, 'relance')).then(() => setErreur(null), (e: Error) => setErreur(e.message));
  return (
    <PageDefilante haut={insets.top + 16}>
      <EnTete debut="Suivi des" fin="candidatures" />
      {erreur && <Bandeau>{erreur}</Bandeau>}
      {!groupes.length && <Texte couleur="doux">Aucune candidature pour le moment. Ouvre une offre, puis touche « Préparer ma candidature ».</Texte>}
      {groupes.map(([nom, liste]) => (
        <View key={nom} style={{ gap: 10 }}>
          <Titre>{`${nom} (${liste.length})`}</Titre>
          {liste.map((c) => (
            <Carte key={c.offre_id} style={{ gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${c.titre}, ${c.entreprise}. Ouvrir la candidature`}
                onPress={() => router.push({ pathname: '/candidature/[id]', params: { id: c.offre_id } })}
                style={({ pressed }) => ({ gap: 4, opacity: pressed ? 0.7 : 1 })}>
                <Texte fort taille={18}>{c.titre}</Texte>
                <Texte taille={15} couleur="doux">{c.entreprise}</Texte>
                <Texte taille={15} couleur="doux">{c.envoi === 'en_cours' ? "Envoi à confirmer : ouvre l'écran d'envoi" : dates(c)}</Texte>
                {!!c.note && <Texte taille={15} numberOfLines={2}>{c.note}</Texte>}
              </Pressable>
              {aRelancer(c) && <Bouton titre="J'ai relancé" onPress={() => relancer(c.offre_id)} />}
            </Carte>
          ))}
        </View>
      ))}
    </PageDefilante>
  );
}
