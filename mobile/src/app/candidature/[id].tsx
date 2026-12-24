import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';

import { useAtelier, versSuivi } from '@/atelier';
import { CarteClaude } from '@/cartes';
import { useClaude } from '@/claude';
import { Bandeau, Bouton, Carte, Champ, Choix, PageDefilante, Texte, Titre } from '@/composants';
import { useDonnees } from '@/donnees';
import { comparer, ETATS, ilYA, jour, nomEtat } from '@/format';
import { ajouterVersion, changerEtat, chatDirect, collerModification, collerRedaction, decider, noterCandidature, preparerModification, preparerRedaction, rangerEchange, redactionDirecte, retirer } from '@/local/candidature.ts';
import type { Reglages, ReponseChat } from '@/local/redaction.ts';
import type { Atelier, Echange, Textes, Version } from '@/types';

/** Textes modifiés mais pas enregistrés : gardés si l'on quitte l'écran. */
const enCours = new Map<number, Textes>();
const VIDE: Textes = { objet: '', mail: '', lettre: '' };
const LIBELLES: [keyof Textes, string][] = [['objet', 'Objet'], ['mail', 'Mail'], ['lettre', 'Lettre']];
const ORIGINES: Record<Version['origine'], string> = { claude: 'Rédigée par Claude', chat: 'Modifiée avec Claude', toi: 'Modifiée par toi' };
const pareils = (a: Textes, b: Textes) => LIBELLES.every(([k]) => a[k] === b[k]);

type Outils = Pick<ReturnType<typeof useAtelier>, 'agir' | 'demander' | 'occupe'>;

/** Copier la demande, l'envoyer dans l'application Claude, revenir coller la réponse : aucun compte de plus, aucune clé. */
function EchangeClaude({ preparer, utiliser, action, occupe, inactif }: { preparer: () => Promise<string>; utiliser: (reponse: string) => Promise<boolean>; action: string; occupe: boolean; inactif?: boolean }) {
  const [reponse, setReponse] = useState('');
  const [etat, setEtat] = useState<{ texte: string; copie: boolean } | null>(null);
  const copier = async () => {
    try {
      await Clipboard.setStringAsync(await preparer());
      setEtat({ texte: 'Demande copiée. Colle-la dans Claude, puis copie sa réponse entière.', copie: true });
    } catch (e) {
      setEtat({ texte: e instanceof Error ? e.message : String(e), copie: false });
    }
  };
  const coller = async () => {
    const recu = await Clipboard.getStringAsync().catch(() => '');
    if (recu) setReponse(recu);
  };
  return (
    <View style={{ gap: 10 }}>
      <Bouton principal titre="1. Copier la demande" inactif={inactif || occupe} onPress={copier} />
      {etat && <Texte accessibilityLiveRegion="polite" taille={15} couleur={etat.copie ? 'accent' : 'alerte'}>{etat.texte}</Texte>}
      <Bouton titre="2. Ouvrir Claude" onPress={() => Linking.openURL('https://claude.ai/new').catch(() => setEtat({ texte: "Impossible d'ouvrir Claude.", copie: false }))} />
      <Bouton titre="3. Coller la réponse" onPress={coller} />
      <Champ label="Réponse de Claude" multiline value={reponse} onChangeText={setReponse} style={{ minHeight: 110, maxHeight: 260, textAlignVertical: 'top' }} />
      <Bouton principal={!!reponse.trim()} titre={action} occupe={occupe} inactif={reponse.trim().length < 10} onPress={async () => { if (await utiliser(reponse)) setReponse(''); }} />
    </View>
  );
}

/** Le chemin gratuit, replié quand l'application parle elle-même à Claude. */
function SansCle({ relie, children }: { relie: boolean; children: ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  if (!relie) return children;
  return (
    <>
      <Bouton titre={ouvert ? 'Masquer le copier-coller' : 'Passer par mon application Claude'} onPress={() => setOuvert(!ouvert)} />
      {ouvert && children}
    </>
  );
}

function Redaction({ a, relie, agir, demander, occupe, fini }: Outils & { a: Atelier; relie: boolean; fini: () => void }) {
  const { modifier } = useDonnees();
  const [reglages, setReglages] = useState<Reglages>({ langue: 'auto', ton: 'naturel', longueur: 'moyenne' });
  const utiliser = async (reponse: string) => {
    const r = await agir('coller', (cx) => collerRedaction(cx, a.offre.id, reponse));
    if (r) fini();
    return !!r;
  };
  const rediger = async () => {
    if (await demander<Textes>('rediger', (cx) => redactionDirecte(cx, a.offre.id, reglages), (cx, v) => ajouterVersion(cx, a.offre.id, v, 'claude'))) fini();
  };
  return (
    <Carte style={{ gap: 14 }}>
      <Titre>{a.versions.length ? 'Rédiger une nouvelle version' : 'Rédiger le mail et la lettre'}</Titre>
      <Choix titre="Langue" valeur={reglages.langue} onChange={(langue) => setReglages({ ...reglages, langue })} valeurs={[['auto', "Celle de l'offre"], ['fr', 'Français'], ['en', 'Anglais']]} />
      <Choix titre="Ton" valeur={reglages.ton} onChange={(ton) => setReglages({ ...reglages, ton })} valeurs={[['naturel', 'Naturel'], ['formel', 'Formel'], ['chaleureux', 'Chaleureux']]} />
      <Choix titre="Longueur de la lettre" valeur={reglages.longueur} onChange={(longueur) => setReglages({ ...reglages, longueur })} valeurs={[['courte', 'Courte'], ['moyenne', 'Moyenne'], ['longue', 'Longue']]} />
      <Texte taille={15} couleur="doux">La demande contient l'annonce et ton CV, sans ton mail ni ton téléphone.</Texte>
      {!a.cv.texte && <Bandeau action={<Bouton titre="Ouvrir mon profil" onPress={() => router.push('/profil')} />}>Le texte de ton CV est vide : Claude n'aurait que tes compétences. Ajoute-le dans « Mon profil ».</Bandeau>}
      {relie && <Bouton principal titre={occupe === 'rediger' ? 'Claude rédige, garde cet écran ouvert…' : 'Rédiger avec Claude'} occupe={occupe === 'rediger'} inactif={!!occupe} onPress={rediger} />}
      <SansCle relie={relie}>
        <EchangeClaude preparer={() => modifier((cx) => preparerRedaction(cx, a.offre.id, reglages))} utiliser={utiliser} action="Utiliser cette réponse" occupe={!!occupe} />
      </SansCle>
    </Carte>
  );
}

function Verifications({ a, modifie }: { a: Atelier; modifie: boolean }) {
  return (
    <Carte style={{ gap: 10 }}>
      <Titre>Vérification des faits</Titre>
      {modifie && <Texte couleur="doux">Enregistre tes modifications pour refaire la vérification.</Texte>}
      {a.controles.map((x) => <Texte key={x} couleur="alerte">{x}.</Texte>)}
      {!a.controles.length && <Texte>Chiffres et compétences : tout figure dans ton profil, le CV joint ou l'annonce.</Texte>}
      <Texte couleur="doux">Relis bien chaque phrase : ce contrôle ne comprend pas le sens du texte.</Texte>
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
          {!!x.apres.length && <Texte taille={15}><Texte taille={15} fort couleur="accent">Après : </Texte>{x.apres.join('\n')}</Texte>}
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
  const { modifier } = useDonnees();
  const { atelier: a, erreur, setErreur, occupe, agir, demander, recharger } = useAtelier(id);
  const claude = useClaude();
  const { relie } = claude;
  const [volet, setVolet] = useState<'textes' | 'chat' | 'suivi'>('textes');
  const [saisie, setSaisie] = useState<Textes | null>(enCours.get(id) ?? null);
  const [redaction, setRedaction] = useState(false);
  const [versions, setVersions] = useState(false);
  const [message, setMessage] = useState('');
  const [attente, setAttente] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [retrait, setRetrait] = useState(false);

  if (!a || relie === null) {
    return (
      <PageDefilante>
        {erreur ? <Bandeau action={<Bouton titre="Réessayer" onPress={() => recharger()} />}>{erreur}</Bandeau> : <Texte couleur="doux">Chargement…</Texte>}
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
    const r = await agir('enregistrer', (cx) => ajouterVersion(cx, id, textes, 'toi'));
    if (r) ecrire(null);
    return !!r;
  };
  /** Les modifications en cours deviennent une version avant toute autre action : rien n'est écrasé. */
  const puis = async (suite: () => unknown) => {
    if (!modifie || (await enregistrer())) await suite();
  };
  const envoyer = () => puis(async () => {
    const demande = message.trim();
    setAttente(demande);
    setMessage('');
    const r = await demander<ReponseChat>('chat', (cx) => chatDirect(cx, id, demande), (cx, x) => rangerEchange(cx, id, demande, x));
    if (!r) setMessage((nouveau) => nouveau || demande); // La demande n'est pas perdue si Claude n'a pas répondu.
    setAttente(null);
  });
  const supprimer = async () => {
    try {
      await modifier((cx) => retirer(cx, id));
      enCours.delete(id);
      versSuivi();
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
          {(!derniere || redaction) && <Redaction a={a} relie={relie} occupe={occupe} fini={() => { ecrire(null); setRedaction(false); }} agir={async (...p) => { let r: Atelier | null = null; await puis(async () => { r = await agir(...p); }); return r; }} demander={async (...p) => { let r: Atelier | null = null; await puis(async () => { r = await demander(...p); }); return r; }} />}
          {bandeau}
          {(derniere || saisie) ? (
            <>
              <Champ label="Objet" value={textes.objet} onChangeText={(objet) => ecrire({ ...textes, objet: objet.replace(/\n/g, ' ') })} />
              <Champ label="Mail" multiline value={textes.mail} onChangeText={(mail) => ecrire({ ...textes, mail })} style={{ minHeight: 200, textAlignVertical: 'top' }} />
              <Champ label="Lettre" multiline value={textes.lettre} onChangeText={(lettre) => ecrire({ ...textes, lettre })} style={{ minHeight: 420, textAlignVertical: 'top' }} />
              {!!a.signature && <Texte taille={15} couleur="doux">Ajouté à la fin du mail et de la lettre :{'\n'}{a.signature}</Texte>}
              {modifie && <Bouton principal titre="Enregistrer mes modifications" occupe={occupe === 'enregistrer'} inactif={!!occupe || !LIBELLES.every(([k]) => textes[k].trim())} onPress={enregistrer} />}
              {derniere && <Verifications a={a} modifie={modifie} />}
              {derniere && !partie && <Bouton principal={!modifie} titre="Préparer l'envoi" inactif={!!occupe} onPress={() => puis(() => router.push({ pathname: '/envoi/[id]', params: { id } }))} />}
              {derniere && !redaction && <Bouton titre="Rédiger une nouvelle version" onPress={() => setRedaction(true)} />}
              {a.versions.length > 1 && <Bouton titre={versions ? 'Masquer les versions' : `Voir les ${a.versions.length} versions`} onPress={() => setVersions(!versions)} />}
              {versions && a.versions.map((v, i) => (
                <Carte key={v.id} style={{ gap: 8 }}>
                  <Texte fort>{ORIGINES[v.origine]}, {ilYA(v.creee_le)}</Texte>
                  <Texte taille={15} couleur="doux" numberOfLines={3}>{v.lettre}</Texte>
                  {i > 0 ? <Bouton titre="Reprendre cette version" inactif={!!occupe} onPress={() => puis(() => agir('enregistrer', (cx) => ajouterVersion(cx, id, v, 'toi')))} /> : <Texte taille={14} couleur="accent">Version actuelle</Texte>}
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
          <Texte couleur="doux">{derniere || relie ? 'Pose une question sur l’offre ou demande une modification : « plus court », « insiste sur Spark », « traduis en anglais ». Tes textes ne changent pas sans ton accord.' : 'Écris d’abord le mail et la lettre dans « Textes », ou relie Claude pour discuter ici.'}</Texte>
          {!relie && <CarteClaude claude={claude} />}
          {a.messages.map((m) => (
            <View key={m.id} style={{ gap: 8 }}>
              <Texte fort>{m.demande}</Texte>
              <Carte style={{ gap: 12 }}>
                {!!m.reponse && <Texte selectable>{m.reponse}</Texte>}
                <Proposition m={m} textes={textes} occupe={!!occupe} decider={(accepter) => puis(() => agir('decider', (cx) => decider(cx, id, m.id, accepter)))} />
              </Carte>
            </View>
          ))}
          {attente && (
            <View style={{ gap: 8 }}>
              <Texte fort>{attente}</Texte>
              <Texte accessibilityLiveRegion="polite" couleur="doux">Claude répond. Garde l'application ouverte…</Texte>
            </View>
          )}
          {bandeau}
          {(derniere || relie) && (
            <Carte style={{ gap: 14 }}>
              <Champ label={relie ? 'Ton message' : 'Ta demande'} multiline maxLength={4000} value={message} onChangeText={setMessage} style={{ minHeight: 80, textAlignVertical: 'top' }} />
              {relie && <Bouton principal titre="Envoyer" occupe={!!attente} inactif={!!occupe || !message.trim()} onPress={envoyer} />}
              {derniere && <SansCle relie={relie}><EchangeClaude
                preparer={async () => {
                  if (modifie && !(await enregistrer())) throw new Error("Tes modifications n'ont pas pu être enregistrées.");
                  return modifier((cx) => preparerModification(cx, id, message.trim()));
                }}
                utiliser={async (reponse) => {
                  // Le message est vide si Android a fermé l'application pendant l'échange avec Claude.
                  const r = await agir('chat', (cx) => collerModification(cx, id, message.trim() || 'Modification demandée à Claude', reponse));
                  if (r) setMessage('');
                  return !!r;
                }}
                action="Voir la proposition"
                occupe={!!occupe}
                inactif={!message.trim()}
              /></SansCle>}
            </Carte>
          )}
        </>
      )}

      {volet === 'suivi' && (
        <>
          <Choix titre="Où en est cette candidature ?" valeur={c?.etat ?? null} onChange={(etat) => agir('suivi', (cx) => changerEtat(cx, id, etat!))} valeurs={ETATS} />
          {c?.envoyee_le && <Texte>Envoyée le {jour(c.envoyee_le)}{c.destinataire ? ` à ${c.destinataire}` : ''}.</Texte>}
          {c?.relance_le && <Texte>Relance conseillée à partir du {jour(c.relance_le)}.</Texte>}
          <Champ label="Notes" multiline value={note ?? c?.note ?? ''} onChangeText={setNote} style={{ minHeight: 110, textAlignVertical: 'top' }} />
          {note !== null && note !== (c?.note ?? '') && <Bouton principal titre="Enregistrer la note" occupe={occupe === 'suivi'} onPress={async () => { if (await agir('suivi', (cx) => noterCandidature(cx, id, note))) setNote(null); }} />}
          {bandeau}
          {c?.etat === 'a_postuler' && !c.envoi && (retrait ? (
            <Bandeau action={<View style={{ flexDirection: 'row', gap: 8 }}><Bouton titre="Supprimer" onPress={supprimer} style={{ flex: 1 }} /><Bouton titre="Garder" onPress={() => setRetrait(false)} style={{ flex: 1 }} /></View>}>
              Supprimer cette candidature, ses textes et ses échanges ? L'offre reste dans tes listes.
            </Bandeau>
          ) : <Bouton titre="Retirer du suivi" onPress={() => setRetrait(true)} />)}
        </>
      )}
    </PageDefilante>
  );
}
