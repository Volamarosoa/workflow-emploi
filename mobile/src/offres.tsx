// Écran de liste partagé par les onglets, et carte d'une offre.
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Bandeau, Bouton, BoutonIcone, Carte, Choix, Etiquette, Texte } from './composants';
import { useDonnees, useListe } from './donnees';
import { contrat, echeance, ilYA, incomplete, jour, lienSur, lieu, pluriel } from './format';
import { LARGEUR, useCouleurs } from './theme';
import type { Liste, Offre } from './types';

export function EnTete({ debut, fin }: { debut: string; fin: string }) {
  return (
    <View style={s.entete}>
      <Texte fort taille={28} accessibilityRole="header" style={{ flex: 1 }}>
        {debut} <Texte fort taille={28} couleur="accent">{fin}</Texte>
      </Texte>
      <BoutonIcone nom="profil" label="Mon profil" onPress={() => router.push('/profil')} />
    </View>
  );
}

export function BoutonsNote({ offre }: { offre: Offre }) {
  const { noterOffre } = useDonnees();
  // Toucher de nouveau le même bouton retire la note.
  const noter = (v: boolean) => noterOffre(offre.id, offre.pertinente === v ? null : v);
  return (
    <View style={s.ligne}>
      <Bouton titre="Pertinente" choisi={offre.pertinente === true} onPress={() => noter(true)} style={{ flex: 1 }} />
      <Bouton titre="Pas pour moi" choisi={offre.pertinente === false} onPress={() => noter(false)} style={{ flex: 1 }} />
    </View>
  );
}

/** Ouvre l'annonce sur son site d'origine. */
export function LiensAnnonce({ offre }: { offre: Offre }) {
  const [echec, setEchec] = useState(false);
  return (
    <>
      {offre.liens.filter((l) => lienSur(l.url)).map((l) => (
        <Bouton key={l.source} titre={l.source === 'Ajout manuel' ? "Voir l'annonce d'origine" : `Voir l'annonce sur ${l.source}`} onPress={() => Linking.openURL(l.url).then(() => setEchec(false), () => setEchec(true))} />
      ))}
      {echec && <Bandeau>Impossible d'ouvrir le site de l'annonce.</Bandeau>}
    </>
  );
}

function CarteOffre({ offre: o, aNoter }: { offre: Offre; aNoter: boolean }) {
  const atouts = o.score.atouts.slice(0, 4).map((a) => a.competence).join(', ');
  return (
    <Carte>
      <Pressable
        onPress={() => router.push({ pathname: '/offre/[id]', params: { id: o.id, ...(aNoter && { noter: '1' }) } })}
        accessibilityRole="button"
        accessibilityLabel={`${o.titre}, ${o.entreprise}, ${incomplete(o) ? 'annonce à compléter' : aNoter ? 'à noter' : `score ${o.score.total} sur 100`}. Ouvrir la fiche`}
        style={({ pressed }) => ({ gap: 6, opacity: pressed ? 0.7 : 1 })}>
        <View style={s.tete}>
          <Texte fort taille={18} style={{ flex: 1 }}>{o.titre}</Texte>
          {!incomplete(o) && !aNoter && <Texte fort taille={30} couleur="accent">{o.score.total}</Texte>}
        </View>
        <Texte taille={15} couleur="doux">{[o.entreprise, lieu(o), contrat(o.contrat)].filter(Boolean).join(' · ')}</Texte>
        <Texte taille={15} couleur="doux">
          {o.publiee_le ? `Publiée le ${jour(o.publiee_le)}` : 'Date de publication inconnue'}. {echeance(o)}.
        </Texte>
        {!!atouts && <Texte taille={15}>Tes atouts : {atouts}</Texte>}
        {incomplete(o) ? <Texte taille={15} fort couleur="accent">Reçue par mail : colle l'annonce pour calculer le score</Texte> : !!o.score.alertes[0] && <Etiquette>{o.score.alertes[0]}</Etiquette>}
        {!aNoter && o.pertinente !== null && <Texte taille={14} fort couleur="accent">{o.pertinente ? 'Notée pertinente' : 'Notée « pas pour moi »'}</Texte>}
      </Pressable>
      <LiensAnnonce offre={o} />
      {aNoter && <BoutonsNote offre={o} />}
    </Carte>
  );
}

function PanneauFiltres() {
  const { filtres, setFiltres, synchro } = useDonnees();
  const cibles = synchro?.profil.cibles.filter((c) => c.active).map((c): [string | null, string] => [c.nom, c.nom]) ?? [];
  const sources = [...new Set(synchro?.offres.flatMap((o) => o.liens.map((l) => l.source)))].sort().map((x): [string | null, string] => [x, x]);
  return (
    <Carte style={{ gap: 14 }}>
      <Choix titre="Score minimum" valeur={filtres.score} onChange={(score) => setFiltres({ ...filtres, score })} valeurs={[[0, 'Tous'], [50, '50'], [60, '60'], [70, '70'], [80, '80']]} />
      <Choix titre="Métier" valeur={filtres.cible} onChange={(cible) => setFiltres({ ...filtres, cible })} valeurs={[[null, 'Tous'], ...cibles]} />
      <Choix titre="Site" valeur={filtres.source} onChange={(source) => setFiltres({ ...filtres, source })} valeurs={[[null, 'Tous'], ...sources]} />
    </Carte>
  );
}

const VIDES: Record<Liste, string> = {
  nouvelles: 'Aucune offre publiée ces 7 derniers jours à ce niveau de score.',
  toutes: 'Aucune offre à ce niveau de score.',
  expirent: "Aucune offre n'expire dans les 7 prochains jours à ce niveau de score.",
  a_verifier: 'Rien à vérifier à ce niveau de score.',
  a_noter: 'Aucune offre à noter pour le moment.',
};

export function EcranListe({ debut, fin, liste: imposee }: { debut: string; fin: string; liste?: Liste }) {
  const c = useCouleurs();
  const insets = useSafeAreaInsets();
  const { synchro, activite, erreur, filtres, synchroniser, collecter } = useDonnees();
  const [periode, setPeriode] = useState<Liste>('nouvelles');
  const [ouvert, setOuvert] = useState(false);
  const liste = imposee ?? periode;
  const { visibles, masquees } = useListe(liste);
  const aVerifier = useListe('a_verifier').visibles.length;
  const aNoter = liste === 'a_noter';
  const mesure = synchro?.mesure;
  const notees = visibles.filter((o) => o.pertinente !== null).length;
  const compte = aNoter ? `${pluriel(notees, 'offre')} ${notees > 1 ? 'notées' : 'notée'} sur ${visibles.length}` : pluriel(visibles.length, 'offre') + (masquees ? `, ${masquees} hors filtres` : '');

  return (
    <FlatList
      data={visibles}
      keyExtractor={(o) => String(o.id)}
      renderItem={({ item }) => <CarteOffre offre={item} aNoter={aNoter} />}
      initialNumToRender={6}
      style={{ backgroundColor: c.fond }}
      contentContainerStyle={[s.page, { paddingTop: insets.top + 16 }]}
      refreshControl={<RefreshControl refreshing={activite === 'synchro'} onRefresh={synchroniser} tintColor={c.accent} colors={[c.accent]} progressViewOffset={insets.top} />}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <EnTete debut={debut} fin={fin} />
          {!!erreur && <Bandeau action={<Bouton titre="Réessayer" onPress={synchroniser} />}>{synchro ? `${erreur} Tu consultes la copie mise à jour ${ilYA(synchro.faite_le)}.` : erreur}</Bandeau>}
          {synchro && !synchro.profil.personnel && <Bandeau>Le PC utilise le profil d'exemple : les scores ne sont pas les tiens.</Bandeau>}
          {!imposee && (
            <View style={s.ligne}>
              <Bouton titre="7 jours" choisi={liste === 'nouvelles'} onPress={() => setPeriode('nouvelles')} style={s.part} />
              <Bouton titre="Toutes" choisi={liste === 'toutes'} onPress={() => setPeriode('toutes')} style={s.part} />
              <Bouton titre={`À vérifier${aVerifier ? ` (${aVerifier})` : ''}`} choisi={liste === 'a_verifier'} onPress={() => setPeriode('a_verifier')} style={s.part} />
            </View>
          )}
          {aNoter && <Texte taille={15} couleur="doux">Postulerais-tu à cette offre ? Le score est caché pour ne pas influencer ta réponse.</Texte>}
          {aNoter && !!mesure?.total && mesure.notees === mesure.total && (
            <Bandeau succes>{`Tout est noté : ${mesure.haut_pertinentes} des 10 offres les mieux classées te conviennent (objectif : 7), et ${mesure.pertinentes} sur ${mesure.total} en tout.`}</Bandeau>
          )}
          <View style={s.ligne}>
            <Texte taille={15} couleur="doux" style={{ flex: 1 }}>
              {compte}
              {synchro ? `\nMis à jour ${ilYA(synchro.faite_le)}` : ''}
            </Texte>
            {!imposee && (activite === 'collecte' ? <Texte taille={15} couleur="accent">Recherche…</Texte> : <BoutonIcone nom="actualiser" label="Chercher de nouvelles offres" onPress={collecter} />)}
            {!aNoter && <BoutonIcone nom="filtres" label={ouvert ? 'Fermer les filtres' : 'Ouvrir les filtres'} actif={ouvert || !!filtres.cible || !!filtres.source} onPress={() => setOuvert(!ouvert)} />}
          </View>
          {ouvert && !aNoter && <PanneauFiltres />}
        </View>
      }
      ListEmptyComponent={<Texte couleur="doux" style={{ paddingVertical: 24 }}>{synchro ? VIDES[liste] : activite ? 'Chargement des offres…' : 'Aucune offre sur ce téléphone pour le moment.'}</Texte>}
    />
  );
}

const s = StyleSheet.create({
  page: { padding: 16, paddingBottom: 32, gap: 14, width: '100%', maxWidth: LARGEUR, alignSelf: 'center' },
  entete: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  part: { flexGrow: 1, paddingHorizontal: 8 },
  tete: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
});
