import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Switch, View } from 'react-native';

import { Bandeau, Bouton, BoutonIcone, Carte, Champ, Interrupteur, PageDefilante, Texte, Titre } from '@/composants';
import { lireNotifications } from '@/base';
import { useDonnees } from '@/donnees';
import { choisirPdf, choisirSauvegarde, partagerSauvegarde } from '@/fichiers';
import { ilYA, pluriel } from '@/format';
import { modifierCv, modifierIdentite, type Identite, type Reglage } from '@/local/moteur.ts';
import { activer, desactiver, disponibles } from '@/notifications';
import { SCORE_PROCHE } from '@/rappels';
import { useCouleurs } from '@/theme';
import type { Cv, Profil, Synchro } from '@/types';

const LANGUES: Record<string, string> = { fr: 'Français', en: 'Anglais', mg: 'Malgache' };
const depuis = (p: Profil): Reglage => ({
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
          <Texte taille={15} couleur="doux">Une relance à faire, une offre qui ferme demain, ou une nouvelle offre à {SCORE_PROCHE} et plus. Les nouvelles offres sont cherchées deux fois par jour environ, même quand l'application est fermée. Android choisit le moment.</Texte>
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

/** Une action, son résultat ou son erreur, affichés sur place. */
function useAction() {
  const [occupe, setOccupe] = useState(false);
  const [retour, setRetour] = useState<{ texte: string; succes: boolean } | null>(null);
  const lancer = async (travail: () => Promise<string | null>) => {
    setOccupe(true);
    setRetour(null);
    try {
      const texte = await travail();
      if (texte) setRetour({ texte, succes: true });
    } catch (e) {
      setRetour({ texte: e instanceof Error ? e.message : String(e), succes: false });
    } finally {
      setOccupe(false);
    }
  };
  return { occupe, lancer, message: retour && <Bandeau succes={retour.succes}>{retour.texte}</Bandeau> };
}

function Coordonnees({ profil }: { profil: Profil }) {
  const { modifier } = useDonnees();
  const { occupe, lancer, message } = useAction();
  const [i, setI] = useState<Identite | null>(null);
  const v = i ?? profil.identite;
  const champ = (cle: 'nom' | 'telephone' | 'email') => ({ value: v[cle], onChangeText: (x: string) => setI({ ...v, [cle]: x }) });
  const enregistrer = () => lancer(async () => {
    const propre = { nom: v.nom.trim(), telephone: v.telephone.trim(), email: v.email.trim(), liens: v.liens.map((l) => l.trim()).filter(Boolean) };
    await modifier((cx) => modifierIdentite(cx, propre), 'tout');
    setI(null);
    return 'Coordonnées enregistrées.';
  });
  return (
    <Carte style={{ gap: 12 }}>
      <Titre>Coordonnées</Titre>
      <Texte taille={15} couleur="doux">Elles signent tes mails et tes lettres. Elles ne sont jamais données à Claude.</Texte>
      <Champ label="Nom" {...champ('nom')} autoCapitalize="words" />
      <Champ label="Téléphone" {...champ('telephone')} keyboardType="phone-pad" />
      <Champ label="Mail" {...champ('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Champ label="Liens, un par ligne" multiline value={v.liens.join('\n')} onChangeText={(x) => setI({ ...v, liens: x.split('\n') })} autoCapitalize="none" autoCorrect={false} />
      {message}
      {i && <Bouton principal titre="Enregistrer mes coordonnées" occupe={occupe} onPress={enregistrer} />}
    </Carte>
  );
}

function MonCv({ cible, nom, cv }: { cible: string; nom: string; cv?: Cv }) {
  const { modifier } = useDonnees();
  const { occupe, lancer, message } = useAction();
  const [texte, setTexte] = useState<string | null>(null);
  const actuel = cv?.texte ?? '';
  const remplacer = () => lancer(async () => {
    const fichier = await choisirPdf();
    if (!fichier) return null;
    await modifier((cx) => modifierCv(cx, cible, { texte: texte ?? actuel, fichier }), 'tout');
    setTexte(actuel); // Le PDF a changé : son texte est à revoir.
    return 'PDF remplacé. Mets aussi à jour le texte ci-dessous : c’est lui que Claude lit.';
  });
  const enregistrer = () => lancer(async () => {
    await modifier((cx) => modifierCv(cx, cible, { texte: texte! }), 'tout');
    setTexte(null);
    return 'Texte du CV enregistré.';
  });
  return (
    <View style={{ gap: 8 }}>
      <Texte fort>{cible}</Texte>
      <Texte taille={15} couleur={cv?.fichier ? 'doux' : 'alerte'}>{cv?.fichier ? nom : 'PDF à ajouter'}</Texte>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Bouton titre={cv?.fichier ? 'Remplacer le PDF' : 'Ajouter le PDF'} inactif={occupe} onPress={remplacer} style={{ flex: 1 }} />
        <Bouton titre={texte === null ? 'Voir le texte' : 'Fermer le texte'} onPress={() => setTexte(texte === null ? actuel : null)} style={{ flex: 1 }} />
      </View>
      {message}
      {texte !== null && <Champ label="Texte lu par Claude" multiline value={texte} onChangeText={setTexte} style={{ minHeight: 160, maxHeight: 320, textAlignVertical: 'top' }} />}
      {texte !== null && texte !== actuel && <Bouton principal titre="Enregistrer le texte" occupe={occupe} onPress={enregistrer} />}
    </View>
  );
}

function Sauvegarde() {
  const { exporter, importer } = useDonnees();
  const { occupe, lancer, message } = useAction();
  const [recu, setRecu] = useState<string | null>(null);
  return (
    <Carte style={{ gap: 12 }}>
      <Titre>Sauvegarde</Titre>
      <Texte>Tout est gardé sur ce téléphone seulement. Enregistre une copie dans Google Drive de temps en temps, surtout avant de changer de téléphone.</Texte>
      <Texte taille={15} couleur="doux">Elle contient ton profil, tes CV et tes candidatures : ne la partage pas.</Texte>
      <Bouton titre="Sauvegarder mes données" inactif={occupe} onPress={() => lancer(async () => { await partagerSauvegarde(await exporter()); return null; })} />
      {recu === null ? (
        <Bouton titre="Reprendre une sauvegarde" inactif={occupe} onPress={() => lancer(async () => { setRecu(await choisirSauvegarde()); return null; })} />
      ) : (
        <Bandeau
          action={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Bouton titre="Remplacer" occupe={occupe} onPress={() => lancer(async () => { await importer(recu); setRecu(null); return 'Sauvegarde reprise.'; })} style={{ flex: 1 }} />
              <Bouton titre="Annuler" inactif={occupe} onPress={() => setRecu(null)} style={{ flex: 1 }} />
            </View>
          }>
          Remplacer toutes les données de ce téléphone par celles du fichier ?
        </Bandeau>
      )}
      {message}
    </Carte>
  );
}

export default function EcranProfil() {
  const c = useCouleurs();
  const { synchro, brouillon, setBrouillon, enregistrerProfil, activite } = useDonnees();
  const [recherche, setRecherche] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [reussi, setReussi] = useState(false);
  if (!synchro) return null;

  const { profil, sources } = synchro;
  const b = brouillon ?? depuis(profil);
  const changer = (k: Partial<Reglage>) => {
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
                  trackColor={{ true: c.accent, false: c.trait }}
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

        <Coordonnees profil={profil} />

        <Carte style={{ gap: 16 }}>
          <Titre>Mes CV</Titre>
          {profil.cibles.map((x) => <MonCv key={x.nom} cible={x.nom} nom={x.cv} cv={synchro.cvs.find((y) => y.nom === x.cv)} />)}
        </Carte>

        <Carte style={{ gap: 8 }}>
          <Titre>Sites consultés</Titre>
          {sources.map((x) => (
            <Texte key={x.source}>
              <Texte fort>{x.source}</Texte> : {x.erreur ? 'en panne' : pluriel(x.recues, 'offre')}, {ilYA(x.faite_le)}
            </Texte>
          ))}
          {!sources.length && <Texte couleur="doux">Aucune recherche effectuée pour l'instant.</Texte>}
          <Texte taille={15} couleur="doux">LinkedIn, Indeed, Asako et France Travail n'autorisent pas la recherche automatique : partage leurs offres vers l'application, ou passe par « Ajouter ».</Texte>
        </Carte>

        <Notifications synchro={synchro} />

        <Sauvegarde />
      </PageDefilante>
    </KeyboardAvoidingView>
  );
}
