import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView } from 'react-native';

import { Bandeau, Bouton, Champ, PageDefilante, Texte } from '@/composants';
import { adresseProbable, useDonnees } from '@/donnees';
import { lireAdresse } from '@/format';

export default function EcranConnexion() {
  const { connexion, connecter } = useDonnees();
  const [adresse, setAdresse] = useState(connexion?.adresse ?? adresseProbable());
  const [code, setCode] = useState(connexion?.code ?? '');
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function valider() {
    const a = lireAdresse(adresse);
    if (!a) return setErreur("L'adresse ressemble à 192.168.1.5:8010. Elle est affichée sur ton PC.");
    setErreur(null);
    setEnvoi(true);
    try {
      await connecter({ adresse: a, code: code.trim().toUpperCase() });
      router.replace('/');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
      setEnvoi(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <PageDefilante>
        <Texte>Tes offres sont préparées par ton PC. Lance le serveur avec l'option « --telephone » : il affiche l'adresse et le code à saisir ici.</Texte>
        <Texte couleur="doux">Le téléphone et le PC doivent être sur le même Wi-Fi. Ensuite, les offres restent consultables sans réseau.</Texte>
        <Champ label="Adresse du PC" value={adresse} onChangeText={setAdresse} placeholder="192.168.1.5:8010" autoCapitalize="none" autoCorrect={false} />
        <Champ label="Code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={8} />
        {erreur && <Bandeau>{erreur}</Bandeau>}
        <Bouton principal titre={envoi ? 'Connexion…' : 'Se connecter'} occupe={envoi} onPress={valider} />
      </PageDefilante>
    </KeyboardAvoidingView>
  );
}
