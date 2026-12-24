import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Bouton, Carte, Etiquette, PageDefilante, Texte, Titre } from '@/composants';
import { useDonnees } from '@/donnees';
import { contrat, echeance, incomplete, jour, lieu, nomEtat } from '@/format';
import { BoutonsNote, LiensAnnonce } from '@/offres';
import { useCouleurs } from '@/theme';
import type { Critere, Offre } from '@/types';

const CRITERES: [Critere, string, number][] = [
  ['competences', 'Compétences', 40], ['missions', 'Missions', 20], ['experience', 'Expérience', 15], ['lieu', 'Lieu', 15], ['langue', 'Langue', 10],
];

function Barre({ nom, points, maximum }: { nom: string; points: number; maximum: number }) {
  const c = useCouleurs();
  return (
    <View accessible accessibilityLabel={`${nom} : ${points} sur ${maximum}`} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Texte taille={15}>{nom}</Texte>
        <Texte taille={15} couleur="doux">{points}/{maximum}</Texte>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.trait, overflow: 'hidden' }}>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: c.accent, width: `${(100 * points) / maximum}%` }} />
      </View>
    </View>
  );
}

function Manques({ titre, lignes }: { titre: string; lignes: Offre['score']['manques'] }) {
  if (!lignes.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Texte taille={15} couleur="doux">{titre}</Texte>
      {lignes.map((m) => (
        <Texte key={m.competence}>
          <Texte fort>{m.competence}</Texte>
          {m.proche ? ` : à présenter comme proche de ${m.proche}, que tu connais` : ''}
        </Texte>
      ))}
    </View>
  );
}

export default function Fiche() {
  const { id, noter } = useLocalSearchParams<{ id: string; noter?: string }>();
  const { synchro } = useDonnees();
  const [entiere, setEntiere] = useState(false);
  const o = synchro?.offres.find((x) => x.id === Number(id));
  if (!o) {
    return (
      <PageDefilante>
        <Texte>{synchro ? "Cette offre n'est plus disponible : elle a expiré ou a été retirée." : 'Chargement de l’offre…'}</Texte>
      </PageDefilante>
    );
  }
  const { score } = o;
  const candidature = synchro?.candidatures.find((x) => x.offre_id === o.id);
  const longue = o.description.length > 900;

  return (
    <PageDefilante>
      <Stack.Screen options={{ title: o.entreprise }} />
      <View style={{ gap: 6 }}>
        <Texte fort taille={26} accessibilityRole="header">{o.titre}</Texte>
        <Texte couleur="doux">{[o.entreprise, lieu(o), contrat(o.contrat)].filter(Boolean).join(' · ')}</Texte>
        <Texte couleur="doux">{o.publiee_le ? `Publiée le ${jour(o.publiee_le)}` : 'Date de publication inconnue'}. {echeance(o)}.</Texte>
      </View>

      {incomplete(o) && (
        <Carte style={{ gap: 12 }}>
          <Titre>Annonce à compléter</Titre>
          <Texte>Cette offre vient d'un mail d'alerte, qui ne contient pas l'annonce. Ouvre-la, copie son texte, puis colle-le ici pour calculer ton score.</Texte>
          <LiensAnnonce offre={o} />
          <Bouton principal titre="Coller l'annonce" onPress={() => router.push({ pathname: '/ajouter', params: { offre: o.id } })} />
        </Carte>
      )}

      {candidature && <Texte fort couleur="accent">Candidature : {nomEtat(candidature.etat).toLowerCase()}</Texte>}
      <Bouton principal={!incomplete(o)} titre={candidature ? 'Ouvrir ma candidature' : 'Préparer ma candidature'} onPress={() => router.push({ pathname: '/candidature/[id]', params: { id: o.id } })} />

      {score.alertes.map((a) => <Etiquette key={a}>{a}</Etiquette>)}

      {!incomplete(o) && <>
      {/* Ouverte depuis « À noter » : le score influencerait la réponse. */}
      {!noter && <Carte style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Texte fort taille={44} couleur="accent">{score.total}</Texte>
          <Texte couleur="doux" style={{ flex: 1 }}>sur 100 pour ta cible {score.cible}</Texte>
        </View>
        {CRITERES.map(([cle, nom, max]) => <Barre key={cle} nom={nom} points={score.detail[cle]} maximum={max} />)}
        {score.plafond !== null && <Texte taille={14} couleur="doux">Score limité à {score.plafond} à cause des points signalés plus haut.</Texte>}
      </Carte>}

      <Carte style={{ gap: 10 }}>
        <Titre>Tes atouts</Titre>
        {score.atouts.length ? score.atouts.map((a) => (
          <Texte key={a.competence}><Texte fort couleur="accent">{a.competence}</Texte> : {a.preuve}</Texte>
        )) : <Texte couleur="doux">Aucune compétence de ton profil n'est citée dans l'annonce.</Texte>}
      </Carte>

      <Carte style={{ gap: 10 }}>
        <Titre>Ce qui manque</Titre>
        {!score.manques.length && <Texte couleur="doux">Aucun manque repéré parmi les compétences connues de l'application.</Texte>}
        <Manques titre="Demandé dans l'annonce" lignes={score.manques.filter((m) => m.demande)} />
        <Manques titre="Souhaité" lignes={score.manques.filter((m) => !m.demande)} />
      </Carte>

      <Texte>CV conseillé : <Texte fort>{synchro?.profil.cibles.find((c) => c.nom === score.cible)?.cv ?? score.cv}</Texte></Texte>

      <Carte style={{ gap: 10 }}>
        <Titre>L'annonce</Titre>
        <Texte selectable>{longue && !entiere ? `${o.description.slice(0, 800).trimEnd()}…` : o.description}</Texte>
        {longue && <Bouton titre={entiere ? "Réduire l'annonce" : "Lire toute l'annonce"} onPress={() => setEntiere(!entiere)} />}
      </Carte>

      <BoutonsNote offre={o} />
      <LiensAnnonce offre={o} />
      </>}
    </PageDefilante>
  );
}
