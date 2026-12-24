// L'aperçu web n'a ni pièces jointes ni partage : il sert à vérifier les écrans.
import { getDocumentAsync } from 'expo-document-picker';

import { lienMail } from './format';
import type { Piece } from './fichiers';

const SUR_TELEPHONE = 'Cette action existe seulement sur le téléphone.';

export async function ecrireMail(m: { destinataire: string; objet: string; corps: string; pieces: Piece[] }): Promise<boolean> {
  window.open(lienMail(m.destinataire, m.objet, m.corps));
  return true;
}
export const partagerPdf = async (_: Piece): Promise<void> => {
  throw new Error(SUR_TELEPHONE);
};
export const partagerSauvegarde = async (_: string): Promise<void> => {
  throw new Error(SUR_TELEPHONE);
};
export async function choisirSauvegarde(): Promise<string | null> {
  const choix = await getDocumentAsync({ type: '*/*' });
  return choix.canceled ? null : choix.assets[0].file!.text();
}
export async function choisirPdf(): Promise<{ nom: string; contenu: string } | null> {
  const choix = await getDocumentAsync({ type: 'application/pdf' });
  if (choix.canceled) return null;
  const octets = new Uint8Array(await choix.assets[0].file!.arrayBuffer());
  return { nom: choix.assets[0].name, contenu: btoa(octets.reduce((t, o) => t + String.fromCharCode(o), '')) };
}
