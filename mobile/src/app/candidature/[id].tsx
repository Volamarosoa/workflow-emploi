import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BoutonCopier, CLAUDE, useAtelier } from '@/atelier';
import { Bandeau, Bouton, Carte, Champ, Choix, PageDefilante, Texte, Titre } from '@/composants';
import { useDonnees } from '@/donnees';
import { comparer, ETATS, ilYA, jour, nomEtat } from '@/format';
import type { Atelier, Echange, Textes, Version } from '@/types';

/** Textes modifiés mais pas enregistrés : gardés si l'on quitte l'écran. */
const enCours = new Map<number, Textes>();
const VIDE: Textes = { objet: '', mail: '', lettre: '' };
const LIBELLES: [keyof Textes, string][] = [['objet', 'Objet'], ['mail', 'Mail'], ['lettre', 'Lettre']];
const ORIGINES: Record<Version['origine'], string> = { claude: 'Rédigée par Claude', chat: 'Modifiée dans le chat', toi: 'Modifiée par toi' };
const pareils = (a: Textes, b: Textes) => LIBELLES.every(([k]) => a[k] === b[k]);

type Outils = Pick<ReturnType<typeof useAtelier>, 'agir' | 'occupe'>;
type Reglages = { langue: 'auto' | 'fr' | 'en'; ton: 'naturel' | 'formel' | 'chaleureux'; longueur: 'courte' | 'moyenne' | 'longue' };

function Redaction({ a, agir, occupe, fini }: Outils & { a: Atelier; fini: (a: Atelier) => void }) {
  const { candidature } = useDonnees();
  const [reglages, setReglages] = useState<Reglages>({ langue: 'auto', ton: 'naturel', longueur: 'moyenne' });
  const [reponse, setReponse] = useState('');
  const [copie, setCopie] = useState<string | null>(null);
  const [manuel, setManuel] = useState(!a.services.claude);
  const lancer = async (...p: Parameters<Outils['agir']>) => {
    const r = await agir(...p);
    if (r) fini(r);
  };
  const copier = async () => {
    try {
      const { texte } = await candidature<{ texte: string }>(a.offre.id, '/demande', { corps: reglages });
      await Clipboard.setStringAsync(texte);
      setCopie('Demande copiée. Colle-la dans ton application Claude, puis copie sa réponse entière.');
    } catch (e) {
      setCopie(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Carte style={{ gap: 14 }}>
      <Titre>{a.versions.length ? 'Rédiger une nouvelle version' : 'Rédiger le mail et la lettre'}</Titre>
      <Choix titre="Langue" valeur={reglages.langue} onChange={(langue) => setReglages({ ...reglages, langue })} valeurs={[['auto', "Celle de l'offre"], ['fr', 'Français'], ['en', 'Anglais']]} />
      <Choix titre="Ton" valeur={reglages.ton} onChange={(ton) => setReglages({ ...reglages, ton })} valeurs={[['naturel', 'Naturel'], ['formel', 'Formel'], ['chaleureux', 'Chaleureux']]} />
      <Choix titre="Longueur de la lettre" valeur={reglages.longueur} onChange={(longueur) => setReglages({ ...reglages, longueur })} valeurs={[['courte', 'Courte'], ['moyenne', 'Moyenne'], ['longue', 'Longue']]} />
      {a.services.claude && (
        <>
          <Bouton principal titre={occupe === 'rediger' ? 'Claude rédige, environ une minute…' : 'Rédiger avec Claude'} occupe={occupe === 'rediger'} inactif={!!occupe} onPress={() => lancer('rediger', '/rediger', reglages, undefined, CLAUDE)} />
          <Texte taille={14} couleur="doux">Dépensé ce mois-ci : {a.services.depense.toFixed(2).replace('.', ',')} $ sur {a.services.plafond} $.</Texte>
          {!manuel && <Bouton titre="Passer par mon application Claude" onPress={() => setManuel(true)} />}
        </>
      )}
      {manuel && (
        <View style={{ gap: 10 }}>
          <Texte taille={15} couleur="doux">Avec ton abonnement Claude, sans clé : copie la demande, envoie-la dans ton application Claude, puis colle sa réponse ici. La demande contient ton CV, sans ton mail ni ton téléphone.</Texte>
          <Bouton principal={!a.services.claude} titre="Copier la demande" onPress={copier} />
          {copie && <Texte accessibilityLiveRegion="polite" taille={15} couleur="violet">{copie}</Texte>}
          <Champ label="Réponse de Claude" multiline value={reponse} onChangeText={setReponse} style={{ minHeight: 110, textAlignVertical: 'top' }} />
          <Bouton titre="Utiliser cette réponse" occupe={occupe === 'coller'} inactif={!!occupe || reponse.trim().length < 10} onPress={() => lancer('coller', '/coller', { texte: reponse })} />
        </View>
      )}
    </Carte>
  );
}

function Verifications({ a, agir, occupe, modifie }: Outils & { a: Atelier; modifie: boolean }) {
  const phrases = a.versions[0].verification;
  return (
    <Carte style={{ gap: 10 }}>
      <Titre>Vérification des faits</Titre>
      {modifie && <Texte couleur="doux">Enregistre tes modifications pour refaire la vérification.</Texte>}
      {a.controles.map((x) => <Texte key={x} couleur="roseFonce">{x}.</Texte>)}
      {phrases?.map((x) => <Texte key={x} couleur="roseFonce">Sans preuve dans le CV joint ou ton profil : « {x} »</Texte>)}
      {!a.controles.length && <Texte>Chiffres et compétences : tout figure dans ton profil, le CV joint ou l'annonce.</Texte>}
      {phrases && !phrases.length && <Texte>Relecture de Claude : chaque affirmation a une preuve.</Texte>}
      {!phrases && <Texte couleur="doux">{a.services.claude ? "Claude n'a pas encore relu cette version phrase par phrase." : 'La relecture phrase par phrase demande une clé Claude. Relis bien chaque affirmation.'}</Texte>}
      {a.services.claude && !phrases && <Bouton titre={occupe === 'relire' ? 'Claude relit…' : 'Faire relire par Claude'} occupe={occupe === 'relire'} inactif={!!occupe || modifie} onPress={() => agir('relire', '/relire', {}, undefined, CLAUDE)} />}
    </Carte>
  );
}

function Proposition({ m, textes, decider, occupe }: { m: Echange; textes: Textes; decider: (accepter: boolean) => void; occupe: boolean }) {
  if (!m.proposition) return null;
  if (m.decision) return <Texte taille={14} couleur="doux">{m.decision === 'acceptee' ? 'Modification acceptée' : 'Modification refusée'}</Texte>;
  const changements = LIBELLES.map(([k, nom]) => ({ nom, ...comparer(textes[k], m.proposition![k]) })).filter((x) => x.avant.length || x.apres.length);
  return (
    <View style={{ gap: 10 }}>
      {!changements.length && <Texte couleur="doux">Cette proposition est identique à tes textes.</Texte>}
      {changements.map((x) => (
        <View key={x.nom} style={{ gap: 6 }}>
          <Texte fort>{x.nom}</Texte>
          {!!x.avant.length && <Texte taille={15} couleur="doux"><Texte taille={15} fort couleur="doux">Avant : </Texte>{x.avant.join('\n')}</Texte>}
          {!!x.apres.length && <Texte taille={15}><Texte taille={15} fort couleur="violet">Après : </Texte>{x.apres.join('\n')}</Texte>}
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Bouton principal titre="Accepter" inactif={occupe} onPress={() => decider(true)} style={{ flex: 1 }} />
        <Bouton titre="Refuser" inactif={occupe} onPress={() => decider(false)} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

export default function EcranCandidature() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { synchro, retirerCandidature } = useDonnees();
  const { atelier: a, erreur, setErreur, occupe, agir, recharger } = useAtelier(id);
  const [volet, setVolet] = useState<'textes' | 'chat' | 'suivi'>('textes');
  const [saisie, setSaisie] = useState<Textes | null>(enCours.get(id) ?? null);
  const [redaction, setRedaction] = useState(false);
  const [versions, setVersions] = useState(false);
  const [message, setMessage] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [retrait, setRetrait] = useState(false);

  if (!a) {
    const copie = synchro?.candidatures.find((c) => c.offre_id === id);
    return (
      <PageDefilante>
        {erreur ? <Bandeau action={<Bouton titre="Réessayer" onPress={() => recharger()} />}>{erreur}</Bandeau> : <Texte couleur="doux">Chargement…</Texte>}
        {erreur && copie?.mail && (
          <Carte style={{ gap: 12 }}>
            <Titre>{copie.titre}</Titre>
            <Texte couleur="doux">Copie gardée sur ce téléphone.</Texte>
            <Texte selectable>{copie.mail}</Texte>
            <BoutonCopier titre="Copier le mail" texte={copie.mail} />
            <Texte selectable>{copie.lettre}</Texte>
            <BoutonCopier titre="Copier la lettre" texte={copie.lettre ?? ''} />
          </Carte>
        )}
      </PageDefilante>
    );
  }

  const derniere = a.versions[0];
  const textes = saisie ?? derniere ?? VIDE;
  const modifie = !!saisie && !pareils(saisie, derniere ?? VIDE);
  const c = a.candidature;
  const partie = c?.envoi === 'fait';
  const ecrire = (t: Textes | null) => {
    if (t) enCours.set(id, t);
    else enCours.delete(id);
    setSaisie(t);
  };
  const enregistrer = async () => {
    const r = await agir('enregistrer', '/versions', textes);
    if (r) ecrire(null);
    return !!r;
  };
  /** Les modifications en cours deviennent une version avant toute autre action : rien n'est écrasé. */
  const puis = async (suite: () => unknown) => {
    if (!modifie || (await enregistrer())) await suite();
  };
  const demander = () =>
    puis(async () => {
      if (await agir('chat', '/chat', { message }, undefined, CLAUDE)) setMessage('');
    });
  const retirer = async () => {
    try {
      await retirerCandidature(id);
      enCours.delete(id);
      router.dismissTo('/suivi');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  };
  const bandeau = erreur && <Bandeau>{erreur}</Bandeau>;

  return (
    <PageDefilante>
      <View style={{ gap: 4 }}>
        <Texte fort taille={22} accessibilityRole="header">{a.offre.titre}</Texte>
        <Texte couleur="doux">{a.offre.entreprise}{c ? ` · ${nomEtat(c.etat)}` : ''}</Texte>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([['textes', 'Textes'], ['chat', 'Chat'], ['suivi', 'Suivi']] as const).map(([v, t]) => <Bouton key={v} titre={t} choisi={volet === v} onPress={() => setVolet(v)} style={{ flex: 1 }} />)}
      </View>

      {volet === 'textes' && (
        <>
          {(!derniere || redaction) && <Redaction a={a} agir={async (...p) => { let r: Atelier | null = null; await puis(async () => { r = await agir(...p); }); return r; }} occupe={occupe} fini={() => { ecrire(null); setRedaction(false); }} />}
          {bandeau}
          {(derniere || saisie) ? (
            <>
              <Champ label="Objet" value={textes.objet} onChangeText={(objet) => ecrire({ ...textes, objet: objet.replace(/\n/g, ' ') })} />
              <Champ label="Mail" multiline value={textes.mail} onChangeText={(mail) => ecrire({ ...textes, mail })} style={{ minHeight: 200, textAlignVertical: 'top' }} />
              <Champ label="Lettre" multiline value={textes.lettre} onChangeText={(lettre) => ecrire({ ...textes, lettre })} style={{ minHeight: 420, textAlignVertical: 'top' }} />
              {!!a.signature && <Texte taille={15} couleur="doux">Ajouté à la fin du mail et de la lettre :{'\n'}{a.signature}</Texte>}
              {modifie && <Bouton principal titre="Enregistrer mes modifications" occupe={occupe === 'enregistrer'} inactif={!!occupe || !LIBELLES.every(([k]) => textes[k].trim())} onPress={enregistrer} />}
              {derniere && <Verifications a={a} agir={agir} occupe={occupe} modifie={modifie} />}
              {derniere && !partie && <Bouton principal={!modifie} titre="Préparer l'envoi" inactif={!!occupe} onPress={() => puis(() => router.push({ pathname: '/envoi/[id]', params: { id } }))} />}
              {derniere && !redaction && <Bouton titre="Rédiger une nouvelle version" onPress={() => setRedaction(true)} />}
              {a.versions.length > 1 && <Bouton titre={versions ? 'Masquer les versions' : `Voir les ${a.versions.length} versions`} onPress={() => setVersions(!versions)} />}
              {versions && a.versions.map((v, i) => (
                <Carte key={v.id} style={{ gap: 8 }}>
                  <Texte fort>{ORIGINES[v.origine]}, {ilYA(v.creee_le)}</Texte>
                  <Texte taille={15} couleur="doux" numberOfLines={3}>{v.lettre}</Texte>
                  {i > 0 ? <Bouton titre="Reprendre cette version" inactif={!!occupe} onPress={() => puis(() => agir('enregistrer', '/versions', { objet: v.objet, mail: v.mail, lettre: v.lettre }))} /> : <Texte taille={14} couleur="violet">Version actuelle</Texte>}
                </Carte>
              ))}
            </>
          ) : (
            <Bouton titre="Écrire moi-même" onPress={() => ecrire({ ...VIDE, objet: `Candidature : ${a.offre.titre}` })} />
          )}
        </>
      )}

      {volet === 'chat' && (
        <>
          {!a.services.claude && <Bandeau>Le chat demande une clé Claude sur ton PC. Sans clé, tu peux continuer la conversation dans ton application Claude et coller le résultat dans « Textes ».</Bandeau>}
          {a.services.claude && !a.messages.length && <Texte couleur="doux">Demande une modification, par exemple « plus court », « insiste sur Spark » ou « traduis en anglais ». Rien ne change sans ton accord.</Texte>}
          {a.messages.map((m) => (
            <View key={m.id} style={{ gap: 8 }}>
              <Texte fort>{m.demande}</Texte>
              <Carte style={{ gap: 12 }}>
                <Texte selectable>{m.reponse}</Texte>
                <Proposition m={m} textes={textes} occupe={!!occupe} decider={(accepter) => puis(() => agir('decider', `/propositions/${m.id}`, { accepter }))} />
              </Carte>
            </View>
          ))}
          {bandeau}
          {a.services.claude && (
            <>
              <Champ label="Ta demande" multiline value={message} onChangeText={setMessage} style={{ minHeight: 80, textAlignVertical: 'top' }} />
              <Bouton principal titre={occupe === 'chat' ? 'Claude répond…' : 'Envoyer à Claude'} occupe={occupe === 'chat'} inactif={!!occupe || !message.trim()} onPress={demander} />
            </>
          )}
        </>
      )}

      {volet === 'suivi' && (
        <>
          <Choix titre="Où en est cette candidature ?" valeur={c?.etat ?? null} onChange={(etat) => agir('suivi', '', { etat }, 'PATCH')} valeurs={ETATS} />
          {c?.envoyee_le && <Texte>Envoyée le {jour(c.envoyee_le)}{c.destinataire ? ` à ${c.destinataire}` : ''}.</Texte>}
          {c?.relance_le && <Texte>Relance conseillée à partir du {jour(c.relance_le)}.</Texte>}
          <Champ label="Notes" multiline value={note ?? c?.note ?? ''} onChangeText={setNote} style={{ minHeight: 110, textAlignVertical: 'top' }} />
          {note !== null && note !== (c?.note ?? '') && <Bouton principal titre="Enregistrer la note" occupe={occupe === 'suivi'} onPress={async () => { if (await agir('suivi', '', { note }, 'PATCH')) setNote(null); }} />}
          {bandeau}
          {c?.etat === 'a_postuler' && !c.envoi && (retrait ? (
            <Bandeau action={<View style={{ flexDirection: 'row', gap: 8 }}><Bouton titre="Supprimer" onPress={retirer} style={{ flex: 1 }} /><Bouton titre="Garder" onPress={() => setRetrait(false)} style={{ flex: 1 }} /></View>}>
              Supprimer cette candidature, ses textes et ses échanges ? L'offre reste dans tes listes.
            </Bandeau>
          ) : <Bouton titre="Retirer du suivi" onPress={() => setRetrait(true)} />)}
        </>
      )}
    </PageDefilante>
  );
}
