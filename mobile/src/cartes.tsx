// Ce que partagent « Mon profil » et le chat.
import { useState } from 'react';
import { Linking } from 'react-native';

import type { useClaude } from './claude';
import { Bandeau, Bouton, Carte, Champ, Texte, Titre } from './composants';
import { PLAFOND } from './local/claude.ts';

/** Une action, son résultat ou son erreur, affichés sur place. */
export function useAction() {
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

/** Relier Claude, voir la dépense du mois, retirer la clé. */
export function CarteClaude({ claude: { relie, depenses, relier, oublier } }: { claude: ReturnType<typeof useClaude> }) {
  const { occupe, lancer, message } = useAction();
  const [cle, setCle] = useState('');
  const ouvrir = (url: string) => Linking.openURL(url).catch(() => undefined);
  return (
    <Carte style={{ gap: 12 }}>
      <Titre>Claude</Titre>
      {relie ? (
        <>
          <Texte>Claude est relié : le chat et la rédaction fonctionnent dans l'application.</Texte>
          <Texte taille={15} couleur="doux">Environ {depenses.toFixed(2).replace('.', ',')} $ utilisés ce mois-ci avec ce téléphone. L'application s'arrête à {PLAFOND} $.</Texte>
          <Bouton titre="Retirer ma clé" inactif={occupe} onPress={() => lancer(async () => { await oublier(); return 'Clé effacée de ce téléphone.'; })} />
        </>
      ) : (
        <>
          <Texte>Pour discuter avec Claude ici, il faut une clé de ta console Claude. Une application n'a pas le droit d'utiliser directement ton abonnement.</Texte>
          <Texte taille={15}>1. Avec un abonnement Max ou Ultra, active d'abord tes crédits API inclus : claude.ai, Paramètres, Facturation. Sinon, l'usage se paie dans la console.</Texte>
          <Texte taille={15}>2. Crée une clé dans la console, puis copie-la.</Texte>
          <Bouton titre="Ouvrir la console Claude" onPress={() => ouvrir('https://platform.claude.com/keys/api-keys')} />
          <Champ label="Clé Claude" value={cle} onChangeText={setCle} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" placeholder="sk-ant-…" />
          <Bouton principal titre="Relier Claude" occupe={occupe} inactif={!cle.trim()} onPress={() => lancer(async () => { await relier(cle); setCle(''); return 'Claude est relié.'; })} />
        </>
      )}
      <Texte taille={15} couleur="doux">Claude reçoit l'annonce, tes compétences et le texte de ton CV. Anthropic garde ces échanges 30 jours. La clé reste chiffrée sur ce téléphone et n'est pas dans tes sauvegardes.</Texte>
      {message}
    </Carte>
  );
}
