// Fichiers et application mail du téléphone.
import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as MailComposer from 'expo-mail-composer';
import { printToFileAsync } from 'expo-print';
import { shareAsync } from 'expo-sharing';

export type Piece = { nom: string } & ({ base64: string } | { html: string });

/** Écrit le fichier dans le cache, sous le nom que verra le recruteur. */
async function ecrire(p: Piece): Promise<string> {
  const f = new File(Paths.cache, p.nom.replace(/[/\\]/g, '_'));
  if (f.exists) f.delete();
  if ('html' in p) {
    const pdf = new File((await printToFileAsync({ html: p.html, width: 595, height: 842 })).uri);
    await pdf.copy(f);
    pdf.delete();
  } else {
    f.create();
    await f.write(p.base64, { encoding: 'base64' });
  }
  return f.uri;
}

/** Ouvre le mail prêt, pièces jointes comprises. Rend false si le téléphone n'a pas d'application mail. */
export async function ecrireMail(m: { destinataire: string; objet: string; corps: string; pieces: Piece[] }): Promise<boolean> {
  if (!(await MailComposer.isAvailableAsync())) return false;
  const attachments: string[] = [];
  for (const p of m.pieces) attachments.push(await ecrire(p));
  await MailComposer.composeAsync({ recipients: [m.destinataire], subject: m.objet, body: m.corps, attachments });
  return true;
}

/** Enregistrer dans Google Drive, envoyer à une autre application… au choix. */
export const partagerPdf = async (p: Piece) => shareAsync(await ecrire(p), { mimeType: 'application/pdf', dialogTitle: p.nom });

export async function partagerSauvegarde(contenu: string): Promise<void> {
  const f = new File(Paths.cache, 'mes-donnees-emploi.json');
  if (f.exists) f.delete();
  f.create();
  await f.write(contenu);
  await shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: 'Enregistrer ma sauvegarde' });
}

/** Rend null si tu refermes le choix sans rien prendre. */
export async function choisirSauvegarde(): Promise<string | null> {
  // Tous les types : Google Drive n'annonce pas toujours un fichier JSON comme tel.
  const choix = await getDocumentAsync({ type: '*/*' });
  return choix.canceled ? null : new File(choix.assets[0].uri).text();
}

export async function choisirPdf(): Promise<{ nom: string; contenu: string } | null> {
  const choix = await getDocumentAsync({ type: 'application/pdf' });
  if (choix.canceled) return null;
  const [f] = choix.assets;
  return { nom: f.name, contenu: await new File(f.uri).base64() };
}
