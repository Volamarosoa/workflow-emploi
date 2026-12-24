import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { BoutonCopier, useAtelier } from '@/atelier';
import { Bandeau, Bouton, Carte, Champ, Interrupteur, PageDefilante, Texte, Titre } from '@/composants';
import { useDonnees } from '@/donnees';
import { ecrireMail, partagerPdf, type Piece } from '@/fichiers';
import { jour, lienMail, lienSur } from '@/format';
import { changerEtat, envoiCommence, lireCv, lireOffre } from '@/local/candidature.ts';
import { lireProfil } from '@/local/moteur.ts';
import { adresseValide, lettreHtml, nomLettre } from '@/local/redaction.ts';

export default function Envoi() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { atelier: a, erreur, setErreur, occupe, agir, recharger } = useAtelier(id);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [cv, setCv] = useState(true);
  const [lettre, setLettre] = useState(true);
  const [vues, setVues] = useState(false);
  const { modifier } = useDonnees();

  const v = a?.versions[0];
  if (!a || !v) {
    return (
      <PageDefilante>
        {erreur ? <Bandeau action={<Bouton titre="Réessayer" onPress={() => recharger()} />}>{erreur}</Bandeau> : <Texte couleur="doux">{a ? 'Écris d’abord le mail et la lettre.' : 'Chargement…'}</Texte>}
      </PageDefilante>
    );
  }

  const c = a.candidature;
  // Une seule adresse dans l'annonce : proposée. Plusieurs : à toi de choisir.
  const destinataire = (saisie ?? (c?.destinataire || (a.adresses.length === 1 ? a.adresses[0] : ''))).trim();
  const points = a.controles;
  const corps = `${v.mail}\n\n${a.signature}`;
  const annonce = a.liens.find((l) => lienSur(l.url));
  const ouvrir = (url: string) => Linking.openURL(url).catch(() => setErreur("Impossible d'ouvrir cette application."));
  const preparerPieces = (avecCv: boolean, avecLettre: boolean) =>
    modifier(async (cx) => {
      const [o, profil] = [await lireOffre(cx, id), await lireProfil(cx)];
      const pieces: Piece[] = [];
      const fichier = avecCv ? await lireCv(cx, profil, o.cible) : null;
      if (fichier?.contenu) pieces.push({ nom: fichier.nom, base64: fichier.contenu });
      if (avecLettre) pieces.push({ nom: nomLettre(profil), html: lettreHtml(profil, o.entreprise, v) });
      return pieces;
    });
  const ouvrirMail = async () => {
    if (!adresseValide(destinataire)) return setErreur("L'adresse du destinataire n'est pas valide.");
    if (!(await agir('envoi', (cx) => envoiCommence(cx, id, destinataire)))) return;
    try {
      const mail = { destinataire, objet: v.objet, corps, pieces: await preparerPieces(cv, lettre) };
      if (!(await ecrireMail(mail))) await Linking.openURL(lienMail(destinataire, v.objet, corps));
    } catch (e) {
      // Aucune application ne s'est ouverte : rien n'a pu partir.
      if (await agir('suivi', (cx) => changerEtat(cx, id, 'a_postuler'))) setErreur(`Le mail n'a pas pu s'ouvrir. ${e instanceof Error ? e.message : ''}`);
    }
  };
  const partager = async (avecCv: boolean) => {
    try {
      const [piece] = await preparerPieces(avecCv, !avecCv);
      await partagerPdf(piece);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  };
  const noterEnvoyee = async () => {
    if (await agir('suivi', (cx) => changerEtat(cx, id, 'envoyee'))) router.dismissTo('/suivi');
  };

  if (c?.envoi === 'fait') {
    return (
      <PageDefilante>
        <Bandeau succes>{`Candidature envoyée${c.destinataire ? ` à ${c.destinataire}` : ''}${c.envoyee_le ? ` le ${jour(c.envoyee_le)}` : ''}.`}</Bandeau>
        {c.relance_le && <Texte>Sans réponse, une relance est conseillée à partir du {jour(c.relance_le)}.</Texte>}
        <Bouton principal titre="Voir mon suivi" onPress={() => router.dismissTo('/suivi')} />
      </PageDefilante>
    );
  }
  if (c?.envoi === 'en_cours' && !occupe) {
    return (
      <PageDefilante>
        <Texte fort taille={22} accessibilityRole="header">Le mail est-il parti ?</Texte>
        <Texte>{`Ton application mail s'est ouverte avec le mail pour ${c.destinataire}. Le téléphone ne dit pas si tu l'as envoyé : en cas de doute, regarde dans tes messages envoyés.`}</Texte>
        {erreur && <Bandeau>{erreur}</Bandeau>}
        <Bouton principal titre="Le mail est bien parti" onPress={() => agir('suivi', (cx) => changerEtat(cx, id, 'envoyee'))} />
        <Bouton titre="Il n'est pas parti" onPress={() => agir('suivi', (cx) => changerEtat(cx, id, 'a_postuler'))} />
      </PageDefilante>
    );
  }

  return (
    <PageDefilante>
      <Texte fort taille={22} accessibilityRole="header">{a.offre.titre}</Texte>
      <Texte couleur="doux">{a.offre.entreprise}</Texte>
      <Texte>Relis tout. Le mail s'ouvre ensuite dans ton application mail, et c'est toi qui l'envoies.</Texte>

      {!!points.length && (
        <Carte style={{ gap: 10 }}>
          <Titre>À vérifier avant l'envoi</Titre>
          {points.map((x) => <Texte key={x} couleur="alerte">{x}</Texte>)}
          <Interrupteur label="J'ai relu ces points" valeur={vues} onChange={setVues} />
        </Carte>
      )}

      <Carte style={{ gap: 12 }}>
        <Titre>Par mail</Titre>
        {!a.adresses.length && <Texte couleur="doux">L'annonce ne donne pas d'adresse : il faut sans doute postuler sur le site.</Texte>}
        <Champ label="Destinataire" value={saisie ?? destinataire} onChangeText={setSaisie} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
        {a.adresses.length > 1 && a.adresses.map((x) => <Bouton key={x} titre={x} choisi={x === destinataire} onPress={() => setSaisie(x)} />)}
        <Texte>Objet : <Texte fort>{v.objet}</Texte></Texte>
        <Texte selectable>{corps}</Texte>
      </Carte>

      <Carte style={{ gap: 8 }}>
        <Titre>Pièces jointes</Titre>
        {a.cv.fichier ? <Interrupteur label={a.cv.nom} valeur={cv} onChange={setCv} /> : <Texte couleur="alerte">Le PDF de ton CV n'est pas sur ce téléphone : ajoute-le dans « Mon profil ».</Texte>}
        <Interrupteur label="Lettre de motivation (PDF)" valeur={lettre} onChange={setLettre} />
        {lettre && <Texte taille={15} couleur="doux" selectable>{v.lettre}</Texte>}
      </Carte>

      {erreur && <Bandeau>{erreur}</Bandeau>}
      <Bouton principal titre={destinataire ? 'Ouvrir dans mon application mail' : 'Indique un destinataire'} occupe={occupe === 'envoi'} inactif={!!occupe || !destinataire || (!!points.length && !vues)} onPress={ouvrirMail} />

      <Carte style={{ gap: 10 }}>
        <Titre>Sur le site de l'annonce</Titre>
        <View style={{ gap: 8 }}>
          <BoutonCopier titre="Copier la lettre" texte={`${v.lettre}\n\n${a.signature.split('\n')[0]}`} />
          <BoutonCopier titre="Copier le mail" texte={corps} />
          <Bouton titre="Enregistrer ou partager la lettre (PDF)" onPress={() => partager(false)} />
          {a.cv.fichier && <Bouton titre="Enregistrer ou partager le CV (PDF)" onPress={() => partager(true)} />}
          {annonce && <Bouton titre="Ouvrir l'annonce" onPress={() => ouvrir(annonce.url)} />}
          <Bouton titre="J'ai postulé, l'ajouter au suivi" inactif={!!occupe} onPress={noterEnvoyee} />
        </View>
      </Carte>
    </PageDefilante>
  );
}
