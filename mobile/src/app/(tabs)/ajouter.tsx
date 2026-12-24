import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Bandeau, Bouton, Champ, PageDefilante, Texte } from '@/composants';
import { useDonnees } from '@/donnees';
import { lienSur, lireDate } from '@/format';
import { EnTete } from '@/offres';

const VIDE = { titre: '', entreprise: '', url: '', lieu: 'Madagascar', publiee: '', fin: '', texte: '' };

/** Première erreur du formulaire, ou null s'il est prêt. */
function verifier(f: typeof VIDE): string | null {
  if (f.titre.trim().length < 2) return "Écris l'intitulé du poste.";
  if (!f.entreprise.trim()) return "Écris le nom de l'entreprise.";
  if (!lienSur(f.url.trim())) return "Colle le lien complet de l'annonce, qui commence par https://.";
  if (f.publiee && !lireDate(f.publiee)) return 'La date de publication doit être écrite comme 24/12/2026.';
  if (f.fin && !lireDate(f.fin)) return "La date de fin doit être écrite comme 24/12/2026.";
  if (f.texte.trim().length < 30) return "Colle le texte de l'annonce : il sert à calculer le score.";
  return null;
}

export default function Ajouter() {
  const insets = useSafeAreaInsets();
  const { ajouterOffre } = useDonnees();
  const [f, setF] = useState(VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const champ = (cle: keyof typeof VIDE) => ({ value: f[cle], onChangeText: (v: string) => setF((avant) => ({ ...avant, [cle]: v })) });

  async function envoyer() {
    const probleme = verifier(f);
    setErreur(probleme);
    if (probleme) return;
    setEnvoi(true);
    try {
      const { id } = await ajouterOffre({
        titre: f.titre.trim(), entreprise: f.entreprise.trim(), url: f.url.trim(), lieu: f.lieu.trim() || 'Madagascar', texte: f.texte,
        ...(f.publiee ? { publiee_le: `${lireDate(f.publiee)}T00:00:00Z` } : {}),
        ...(f.fin ? { fin_annonce: `${lireDate(f.fin)}T23:59:00Z` } : {}),
      });
      setF(VIDE);
      router.push({ pathname: '/offre/[id]', params: { id } });
    } catch (e) {
      setErreur(`Offre non ajoutée. ${e instanceof Error ? e.message : ''}`);
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <PageDefilante haut={insets.top + 16}>
        <EnTete debut="Ajouter" fin="une offre" />
        <Texte couleur="doux">Pour une offre vue sur Asako, LinkedIn ou ailleurs.</Texte>
        <Champ label="Poste" {...champ('titre')} maxLength={200} />
        <Champ label="Entreprise" {...champ('entreprise')} maxLength={200} />
        <Champ label="Lien de l'annonce" {...champ('url')} keyboardType="url" autoCapitalize="none" autoCorrect={false} />
        <Champ label="Lieu" {...champ('lieu')} />
        <Champ label="Date de publication (facultatif)" {...champ('publiee')} placeholder="24/12/2026" />
        <Champ label="Fin de l'annonce (facultatif)" {...champ('fin')} placeholder="24/12/2026" />
        <Champ label="Texte de l'annonce" {...champ('texte')} multiline maxLength={50000} placeholder="Copie l'annonce et colle-la ici" style={{ minHeight: 160, textAlignVertical: 'top' }} />
        {erreur && <Bandeau>{erreur}</Bandeau>}
        <Bouton principal titre={envoi ? 'Calcul du score…' : 'Ajouter et noter'} occupe={envoi} onPress={envoyer} />
      </PageDefilante>
    </KeyboardAvoidingView>
  );
}
