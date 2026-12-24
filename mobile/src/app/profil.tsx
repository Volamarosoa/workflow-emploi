import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Switch, View } from 'react-native';

import { Bandeau, Bouton, BoutonIcone, Carte, Champ, Interrupteur, PageDefilante, Texte, Titre } from '@/composants';
import { lireNotifications } from '@/base';
import { useDonnees, type Brouillon } from '@/donnees';
import { ilYA, pluriel } from '@/format';
import { activer, desactiver, disponibles } from '@/notifications';
import { SCORE_PROCHE } from '@/rappels';
import { useCouleurs } from '@/theme';
import type { Profil, Synchro } from '@/types';

const LANGUES: Record<string, string> = { fr: 'Français', en: 'Anglais', mg: 'Malgache' };
const depuis = (p: Profil): Brouillon => ({
  annees: p.annees_experience,
  competences: Object.fromEntries(p.competences.map((c) => [c.nom, c.preuve])),
  cibles: p.cibles.filter((c) => c.active).map((c) => c.nom),
});

function Notifications({ synchro }: { synchro: Synchro }) {
  const [actives, setActives] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  useEffect(() => {
    lireNotifications().then(setActives);
  }, []);
  async function changer(v: boolean) {
    setActives(v);
    setRefus(null);
    try {
      const probleme = v ? await activer(synchro) : (await desactiver(), null);
      if (probleme) {
        setActives(false);
        setRefus(probleme);
      }
    } catch (e) {
      setActives(!v);
      setRefus(`Réglage non enregistré. ${e instanceof Error ? e.message : ''}`);
    }
  }
  return (
    <Carte style={{ gap: 8 }}>
      <Titre>Notifications</Titre>
      {disponibles ? (
        <>
          <Interrupteur label="Me prévenir sur ce téléphone" valeur={actives} onChange={changer} />
          <Texte taille={15} couleur="doux">Une relance à faire, une offre qui ferme demain, ou une nouvelle offre à {SCORE_PROCHE} et plus. Pour les nouvelles offres, ton PC doit être allumé, avec le serveur lancé, sur le même Wi-Fi.</Texte>
        </>
      ) : <Texte couleur="doux">Elles se règlent sur le téléphone, pas dans l'aperçu web.</Texte>}
      {refus && <Bandeau>{refus}</Bandeau>}
    </Carte>
  );
}

function Competence({ nom, preuve, onChange, onRetirer }: { nom: string; preuve: string; onChange: (p: string) => void; onRetirer: () => void }) {
  const [ouverte, setOuverte] = useState(preuve === '');
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Texte fort>{nom}</Texte>
          {!ouverte && <Texte taille={15} couleur={preuve.trim() ? 'doux' : 'alerte'}>{preuve.trim() || 'Preuve à écrire'}</Texte>}
        </View>
        <BoutonIcone nom={ouverte ? 'fermer' : 'modifier'} label={ouverte ? `Fermer ${nom}` : `Modifier ${nom}`} onPress={() => setOuverte(!ouverte)} />
      </View>
      {ouverte && (
        <>
          <Champ label="Preuve" value={preuve} onChangeText={onChange} maxLength={300} multiline placeholder="Où l'as-tu utilisée, avec quel résultat ?" />
          <Bouton titre={`Retirer ${nom}`} onPress={onRetirer} />
        </>
      )}
    </View>
  );
}

export default function EcranProfil() {
  const c = useCouleurs();
  const { synchro, connexion, brouillon, setBrouillon, enregistrerProfil, activite } = useDonnees();
  const [recherche, setRecherche] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [reussi, setReussi] = useState(false);
  if (!synchro) {
    return (
      <PageDefilante>
        <Texte>Ton profil s'affichera après la première connexion au PC.</Texte>
        <Bouton titre="Connexion au PC" onPress={() => router.push('/connexion')} />
      </PageDefilante>
    );
  }

  const { profil, sources } = synchro;
  const b = brouillon ?? depuis(profil);
  const changer = (k: Partial<Brouillon>) => {
    setMessage(null);
    setBrouillon({ ...b, ...k });
  };
  const mot = recherche.trim().toLowerCase();
  const propositions = mot ? profil.connues.filter((n) => !(n in b.competences) && n.toLowerCase().includes(mot)).slice(0, 6) : [];
  const occupe = activite === 'score';

  async function enregistrer() {
    setReussi(false);
    const sansPreuve = Object.keys(b.competences).filter((n) => b.competences[n].trim().length < 3);
    if (sansPreuve.length) return setMessage(`Écris une preuve pour : ${sansPreuve.join(', ')}.`);
    try {
      await enregistrerProfil({ ...b, competences: Object.fromEntries(Object.entries(b.competences).map(([n, p]) => [n, p.trim()])) });
      setReussi(true);
      setMessage('Profil enregistré, scores recalculés.');
    } catch (e) {
      setMessage(`Profil non enregistré. ${e instanceof Error ? e.message : ''}`);
    }
  }

  const enregistrement = (
    <>
      {message && <Bandeau succes={reussi}>{message}</Bandeau>}
      {brouillon && (
        <View style={{ gap: 8 }}>
          <Bouton principal titre={occupe ? 'Calcul des scores…' : 'Enregistrer et recalculer les scores'} occupe={occupe} onPress={enregistrer} />
          <Bouton titre="Annuler mes modifications" inactif={occupe} onPress={() => { setBrouillon(null); setMessage(null); }} />
        </View>
      )}
    </>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <PageDefilante>
        <Texte couleur="doux">{profil.personnel ? 'Ce profil sert à noter les offres. Vérifie-le : un atout sans preuve réelle te desservirait en entretien.' : "Profil d'exemple. Il deviendra le tien dès que tu l'enregistreras."}</Texte>
        {enregistrement}

        <Carte style={{ gap: 12 }}>
          <Titre>Métiers recherchés</Titre>
          {profil.cibles.map(({ nom, cv }) => {
            const active = b.cibles.includes(nom);
            const seule = active && b.cibles.length === 1;
            return (
              <View key={nom} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Texte fort>{nom}</Texte>
                  <Texte taille={14} couleur="doux">{cv}</Texte>
                </View>
                <Switch
                  accessibilityLabel={nom}
                  value={active}
                  disabled={seule || occupe}
                  onValueChange={(v) => changer({ cibles: v ? [...b.cibles, nom] : b.cibles.filter((x) => x !== nom) })}
                  trackColor={{ true: c.violet, false: c.trait }}
                  thumbColor="#ffffff"
                  {...{ activeThumbColor: '#ffffff' }} // Même réglage pour l'aperçu web.
                />
              </View>
            );
          })}
          {b.cibles.length === 1 && <Texte taille={14} couleur="doux">Il faut garder au moins un métier.</Texte>}
        </Carte>

        <Carte style={{ gap: 12 }}>
          <Titre>Expérience et langues</Titre>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Texte style={{ flex: 1 }}>{pluriel(b.annees, 'an')} d'expérience</Texte>
            <Bouton titre="Moins" inactif={b.annees === 0 || occupe} onPress={() => changer({ annees: b.annees - 1 })} />
            <Bouton titre="Plus" inactif={b.annees === 50 || occupe} onPress={() => changer({ annees: b.annees + 1 })} />
          </View>
          {Object.entries(profil.langues).map(([l, niveau]) => <Texte key={l}>{LANGUES[l] ?? l} : {niveau}</Texte>)}
          <Texte>Pays : {profil.pays}, et télétravail</Texte>
        </Carte>

        <Carte style={{ gap: 14 }}>
          <Titre>{pluriel(Object.keys(b.competences).length, 'compétence')}</Titre>
          <Champ label="Ajouter une compétence" value={recherche} onChangeText={setRecherche} placeholder="Snowflake, Terraform…" autoCorrect={false} />
          {propositions.map((n) => (
            <Bouton key={n} titre={`Ajouter ${n}`} inactif={occupe} onPress={() => { changer({ competences: { [n]: '', ...b.competences } }); setRecherche(''); }} />
          ))}
          {!!mot && !propositions.length && <Texte taille={15} couleur="doux">Déjà dans ton profil, ou pas encore reconnue dans les annonces.</Texte>}
          {Object.entries(b.competences).map(([nom, preuve]) => (
            <Competence
              key={nom}
              nom={nom}
              preuve={preuve}
              onChange={(p) => changer({ competences: { ...b.competences, [nom]: p } })}
              onRetirer={() => changer({ competences: Object.fromEntries(Object.entries(b.competences).filter(([n]) => n !== nom)) })}
            />
          ))}
        </Carte>
        {brouillon && enregistrement}

        <Carte style={{ gap: 8 }}>
          <Titre>Sites consultés</Titre>
          {sources.map((x) => (
            <Texte key={x.source}>
              <Texte fort>{x.source}</Texte> : {x.erreur ? 'en panne' : pluriel(x.recues, 'offre')}, {ilYA(x.faite_le)}
            </Texte>
          ))}
          {!sources.length && <Texte couleur="doux">Aucune recherche effectuée pour l'instant.</Texte>}
          {!synchro.services.alertes && <Texte taille={15} couleur="doux">Les alertes LinkedIn, Indeed et France Travail reçues par mail ne sont pas lues : l'autorisation se donne sur le PC.</Texte>}
        </Carte>

        <Notifications synchro={synchro} />

        <Carte style={{ gap: 10 }}>
          <Titre>Connexion au PC</Titre>
          <Texte>{connexion?.adresse}, mis à jour {ilYA(synchro.faite_le)}</Texte>
          <Bouton titre="Modifier la connexion" onPress={() => router.push('/connexion')} />
        </Carte>
      </PageDefilante>
    </KeyboardAvoidingView>
  );
}
