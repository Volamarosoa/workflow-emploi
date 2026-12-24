import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { BoutonCopier, useAtelier } from '@/atelier';
import { Bandeau, Bouton, Carte, Champ, Interrupteur, PageDefilante, Texte, Titre } from '@/composants';
import { jour, lienMail, lienSur } from '@/format';

export default function Envoi() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { atelier: a, erreur, setErreur, occupe, agir, recharger } = useAtelier(id);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [cv, setCv] = useState(true);
  const [lettre, setLettre] = useState(true);
  const [vues, setVues] = useState(false);
  const [essai, setEssai] = useState(false);

  const v = a?.versions[0];
  if (!a || !v) {
    return (
      <PageDefilante>
        {erreur ? <Bandeau action={<Bouton titre="Réessayer" onPress={() => recharger()} />}>{erreur}</Bandeau> : <Texte couleur="doux">{a ? 'Écris d’abord le mail et la lettre.' : 'Chargement…'}</Texte>}
      </PageDefilante>
    );
  }

  const { gmail } = a.services;
  const c = a.candidature;
  // Une seule adresse dans l'annonce : proposée. Plusieurs : à toi de choisir.
  const destinataire = (saisie ?? (c?.destinataire || (a.adresses.length === 1 ? a.adresses[0] : ''))).trim();
  const points = [...a.controles, ...(v.verification ?? []).map((x) => `Sans preuve : « ${x} »`)];
  const corps = `${v.mail}\n\n${a.signature}`;
  const annonce = a.liens.find((l) => lienSur(l.url));
  const ouvrir = (url: string) => Linking.openURL(url).catch(() => setErreur("Impossible d'ouvrir cette application."));
  const envoyer = async (pourMoi: boolean) => {
    setEssai(false);
    const r = await agir(pourMoi ? 'essai' : 'envoi', '/envoyer', { version_id: v.id, destinataire, joindre_cv: cv && !!a.cv, joindre_lettre: lettre, alertes_vues: vues, essai: pourMoi }, undefined, 120_000);
    if (r) setEssai(pourMoi);
    // Après un échec, l'état réel est celui du PC : le mail est peut-être parti.
    else if (!pourMoi) await recharger(true);
  };
  const noterEnvoyee = async () => {
    if (await agir('suivi', '', { etat: 'envoyee' }, 'PATCH')) router.dismissTo('/suivi');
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
        <Bandeau>{`Gmail n'a pas confirmé l'envoi à ${c.destinataire}. Regarde dans les messages envoyés de ${gmail ?? 'ton compte'} avant de continuer.`}</Bandeau>
        <Bouton principal titre="Le mail est bien parti" onPress={() => agir('suivi', '', { envoi_parti: true }, 'PATCH')} />
        <Bouton titre="Il n'est pas parti" onPress={() => agir('suivi', '', { envoi_parti: false }, 'PATCH')} />
      </PageDefilante>
    );
  }

  return (
    <PageDefilante>
      <Texte fort taille={22} accessibilityRole="header">{a.offre.titre}</Texte>
      <Texte couleur="doux">{a.offre.entreprise}</Texte>
      <Texte>Relis tout : rien ne part à l'entreprise sans le bouton « Envoyer ».</Texte>

      {!!points.length && (
        <Carte style={{ gap: 10 }}>
          <Titre>À vérifier avant l'envoi</Titre>
          {points.map((x) => <Texte key={x} couleur="roseFonce">{x}</Texte>)}
          <Interrupteur label="J'ai relu ces points" valeur={vues} onChange={setVues} />
        </Carte>
      )}

      <Carte style={{ gap: 12 }}>
        <Titre>Par mail</Titre>
        {!a.adresses.length && <Texte couleur="doux">L'annonce ne donne pas d'adresse : il faut sans doute postuler sur le site.</Texte>}
        <Champ label="Destinataire" value={saisie ?? destinataire} onChangeText={setSaisie} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
        {a.adresses.length > 1 && a.adresses.map((x) => <Bouton key={x} titre={x} choisi={x === destinataire} onPress={() => setSaisie(x)} />)}
        {gmail && <Texte>De : {gmail}</Texte>}
        <Texte>Objet : <Texte fort>{v.objet}</Texte></Texte>
        <Texte selectable>{corps}</Texte>
      </Carte>

      <Carte style={{ gap: 8 }}>
        <Titre>Pièces jointes</Titre>
        {a.cv ? <Interrupteur label={a.cv} valeur={cv} onChange={setCv} /> : <Texte couleur="roseFonce">Le fichier de ton CV est introuvable sur ton PC.</Texte>}
        <Interrupteur label="Lettre de motivation (PDF)" valeur={lettre} onChange={setLettre} />
        {lettre && <Texte taille={15} couleur="doux" selectable>{v.lettre}</Texte>}
      </Carte>

      {erreur && <Bandeau>{erreur}</Bandeau>}
      {essai && <Bandeau succes>{`Essai envoyé à ${gmail}. Vérifie le mail et ses pièces jointes.`}</Bandeau>}
      {gmail ? (
        <>
          <Bouton titre="M'envoyer un essai" occupe={occupe === 'essai'} inactif={!!occupe} onPress={() => envoyer(true)} />
          <Bouton principal titre={destinataire ? `Envoyer à ${destinataire}` : 'Indique un destinataire'} occupe={occupe === 'envoi'} inactif={!!occupe || !destinataire || (!!points.length && !vues)} onPress={() => envoyer(false)} />
        </>
      ) : (
        <Carte style={{ gap: 10 }}>
          <Texte>Gmail n'est pas connecté sur ton PC. Tu peux ouvrir ce mail dans l'application mail du téléphone : pense à joindre ton CV et ta lettre toi-même.</Texte>
          <Bouton principal={!!a.adresses.length} titre="Ouvrir dans mon application mail" inactif={!!points.length && !vues} onPress={() => ouvrir(lienMail(destinataire, v.objet, corps))} />
        </Carte>
      )}

      <Carte style={{ gap: 10 }}>
        <Titre>Sur le site de l'annonce</Titre>
        <View style={{ gap: 8 }}>
          <BoutonCopier titre="Copier la lettre" texte={`${v.lettre}\n\n${a.signature.split('\n')[0]}`} />
          <BoutonCopier titre="Copier le mail" texte={corps} />
          {annonce && <Bouton titre="Ouvrir l'annonce" onPress={() => ouvrir(annonce.url)} />}
          <Bouton titre="J'ai postulé, l'ajouter au suivi" inactif={!!occupe} onPress={noterEnvoyee} />
        </View>
      </Carte>
    </PageDefilante>
  );
}
