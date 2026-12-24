import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Bandeau, Bouton, Champ, PageDefilante, Texte } from '@/composants';
import { useDonnees } from '@/donnees';
import { incomplete, lienSur, lireDate, lirePartage } from '@/format';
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
  const { ajouterOffre, synchro } = useDonnees();
  const { offre, partage, recu_le } = useLocalSearchParams<{ offre?: string; partage?: string; recu_le?: string }>();
  const [f, setF] = useState(VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const [refusCollage, setRefusCollage] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const aCompleter = synchro?.offres.find((o) => o.id === Number(offre) && incomplete(o)); // Une annonce déjà collée ne peut pas être remplacée par erreur.

  /** Remplit seulement ce que le partage contient : le reste du formulaire est gardé. */
  const remplir = (recu: string) => {
    setErreur(null);
    setRefusCollage(null);
    const lu = Object.fromEntries(Object.entries(lirePartage(recu)).filter(([, v]) => v));
    if (!Object.keys(lu).length) return setRefusCollage("Rien à reprendre. Copie d'abord le lien ou le texte de l'annonce.");
    setF((avant) => ({ ...avant, ...lu }));
  };
  useEffect(() => {
    if (!partage) return;
    setF(VIDE);
    remplir(partage);
    router.setParams({ partage: undefined, recu_le: undefined, offre: undefined }); // Sinon, revenir sur l'onglet effacerait la saisie.
  }, [partage, recu_le]);
  useEffect(() => {
    if (aCompleter) setF({ ...VIDE, titre: aCompleter.titre, entreprise: aCompleter.entreprise, lieu: aCompleter.lieu, url: aCompleter.liens[0]?.url ?? '' });
  }, [aCompleter?.id]);
  const abandonner = () => {
    setF(VIDE);
    setErreur(null);
    setRefusCollage(null);
    router.setParams({ offre: undefined });
  };

  const champ = (cle: keyof typeof VIDE) => ({ value: f[cle], onChangeText: (v: string) => setF((avant) => ({ ...avant, [cle]: v })) });

  async function envoyer() {
    const probleme = verifier(f);
    setErreur(probleme);
    if (probleme) return;
    setEnvoi(true);
    try {
      const { id } = await ajouterOffre({
        titre: f.titre.trim(), entreprise: f.entreprise.trim(), url: f.url.trim(), lieu: f.lieu.trim() || 'Madagascar', texte: f.texte,
        ...(aCompleter ? { offre_id: aCompleter.id } : {}),
        ...(f.publiee ? { publiee_le: `${lireDate(f.publiee)}T00:00:00Z` } : {}),
        ...(f.fin ? { fin_annonce: `${lireDate(f.fin)}T23:59:00Z` } : {}),
      });
      abandonner();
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
        {aCompleter ? (
          <>
            <Texte couleur="doux">Offre reçue par mail : il manque seulement le texte de l'annonce, en bas de la page.</Texte>
            <Bouton titre="Ajouter plutôt une autre offre" onPress={abandonner} />
          </>
        ) : <Texte couleur="doux">Pour une offre vue sur Asako, LinkedIn ou ailleurs. Copie son lien ou son texte, puis reviens ici.</Texte>}
        <Bouton titre="Coller ce que j'ai copié" onPress={async () => remplir(await Clipboard.getStringAsync().catch(() => ''))} />
        {refusCollage && <Bandeau>{refusCollage}</Bandeau>}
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
