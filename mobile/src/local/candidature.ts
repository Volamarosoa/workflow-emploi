// Candidatures : versions des textes, demandes à Claude, envoi et suivi.
import type { Atelier, Candidature, Echange, Etat, Offre, Textes, Version } from '../types';
import { lireProfil, maintenant, type Base } from './moteur.ts';
import type { Demande } from './claude.ts';
import { adresses, appelChat, appelRedaction, demandeModification, demandeRedaction, lireReponse, signaler, signature, sources, type Reglages, type ReponseChat } from './redaction.ts';
import type { ProfilComplet } from './score.ts';
import { iso } from './texte.ts';

const RELANCE = 7 * 24 * 3600 * 1000;

export async function lireOffre(cx: Base, id: number): Promise<Offre & { cible: string }> {
  const l = await cx.getFirstAsync<Offre & { detail: string }>('SELECT o.*, s.detail FROM offre o JOIN score s ON s.offre_id = o.id WHERE o.id = ?', [id]);
  if (!l) throw new Error('Offre introuvable.');
  return { ...l, cible: JSON.parse(l.detail).cible };
}

/** Le CV conseillé pour ce métier. */
export async function lireCv(cx: Base, profil: ProfilComplet, cible: string): Promise<{ nom: string; texte: string; contenu: string | null }> {
  const nom = (profil.cibles[cible] ?? Object.values(profil.cibles)[0]).cv;
  return (await cx.getFirstAsync<{ nom: string; texte: string; contenu: string | null }>('SELECT * FROM cv WHERE nom = ?', [nom])) ?? { nom, texte: '', contenu: null };
}

const creer = (cx: Base, id: number) =>
  cx.runAsync('INSERT INTO candidature (offre_id, modifiee_le) VALUES (?, ?) ON CONFLICT (offre_id) DO UPDATE SET modifiee_le = excluded.modifiee_le', [id, maintenant()]);

const lireVersions = (cx: Base, id: number) => cx.getAllAsync<Version>('SELECT id, objet, mail, lettre, origine, creee_le FROM brouillon_version WHERE offre_id = ? ORDER BY id DESC', [id]);

async function lireMessages(cx: Base, id: number): Promise<Echange[]> {
  const l = await cx.getAllAsync<Omit<Echange, 'proposition'> & { proposition: string | null }>('SELECT id, demande, reponse, proposition, decision FROM message_chat WHERE offre_id = ? ORDER BY id', [id]);
  return l.map((m) => ({ ...m, proposition: m.proposition ? JSON.parse(m.proposition) : null }));
}

export async function atelier(cx: Base, id: number): Promise<Atelier> {
  const [o, profil] = [await lireOffre(cx, id), await lireProfil(cx)];
  const cv = await lireCv(cx, profil, o.cible);
  const versions = await lireVersions(cx, id);
  return {
    offre: { id: o.id, titre: o.titre, entreprise: o.entreprise },
    liens: await cx.getAllAsync('SELECT source, url FROM offre_source WHERE offre_id = ? ORDER BY source', [id]),
    candidature: await cx.getFirstAsync('SELECT * FROM candidature WHERE offre_id = ?', [id]),
    versions,
    messages: await lireMessages(cx, id),
    controles: versions.length ? signaler(versions[0], sources(profil, cv.texte), profil, `${o.titre}\n${o.entreprise}\n${o.description}`) : [],
    adresses: adresses(o.description),
    signature: signature(profil),
    cv: { nom: cv.nom, fichier: cv.contenu !== null, texte: !!cv.texte.trim() },
  };
}

/** Toutes les candidatures, même quand l'offre a expiré, avec les derniers textes. */
export const suivi = (cx: Base) =>
  cx.getAllAsync<Candidature>(`
    SELECT c.*, o.titre, o.entreprise, v.objet, v.mail, v.lettre
    FROM candidature c JOIN offre o ON o.id = c.offre_id
    LEFT JOIN brouillon_version v ON v.id = (SELECT max(id) FROM brouillon_version WHERE offre_id = c.offre_id)
    ORDER BY c.modifiee_le DESC, c.offre_id`);

// Textes

export async function ajouterVersion(cx: Base, id: number, v: Textes, origine: Version['origine']): Promise<void> {
  await creer(cx, id);
  await cx.runAsync('INSERT INTO brouillon_version (offre_id, objet, mail, lettre, origine, creee_le) VALUES (?, ?, ?, ?, ?, ?)', [
    id, v.objet.trim().split(/\s+/).join(' '), v.mail.trim(), v.lettre.trim(), origine, maintenant(),
  ]);
}

/** Ce que Claude lit pour toute demande : l'annonce, le profil et le texte du CV. */
async function contexte(cx: Base, id: number) {
  const [o, profil] = [await lireOffre(cx, id), await lireProfil(cx)];
  return [o, profil, (await lireCv(cx, profil, o.cible)).texte] as const;
}

export const preparerRedaction = async (cx: Base, id: number, r: Reglages): Promise<string> => demandeRedaction(...(await contexte(cx, id)), r);
export const redactionDirecte = async (cx: Base, id: number, r: Reglages): Promise<Demande> => appelRedaction(...(await contexte(cx, id)), r);
export const chatDirect = async (cx: Base, id: number, message: string): Promise<Demande> =>
  appelChat(...(await contexte(cx, id)), (await lireVersions(cx, id))[0], await lireMessages(cx, id), message);

export const collerRedaction = async (cx: Base, id: number, texte: string) => ajouterVersion(cx, id, lireReponse(texte), 'claude');

export async function preparerModification(cx: Base, id: number, message: string): Promise<string> {
  const [derniere] = await lireVersions(cx, id);
  if (!derniere) throw new Error("Il n'y a pas encore de texte à modifier.");
  return demandeModification(...(await contexte(cx, id)), derniere, await lireMessages(cx, id), message);
}

/** La réponse devient une proposition : rien ne change sans accord. */
export async function collerModification(cx: Base, id: number, message: string, texte: string): Promise<void> {
  const { avant, ...proposition } = lireReponse(texte);
  await rangerEchange(cx, id, message, { reponse: avant, proposition });
}

export async function rangerEchange(cx: Base, id: number, message: string, r: ReponseChat): Promise<void> {
  const complete = r.proposition && [r.proposition.objet, r.proposition.mail, r.proposition.lettre].every((t) => t.trim());
  await creer(cx, id);
  await cx.runAsync('INSERT INTO message_chat (offre_id, demande, reponse, proposition, creee_le) VALUES (?, ?, ?, ?, ?)', [id, message.trim(), r.reponse.trim(), complete ? JSON.stringify(r.proposition) : null, maintenant()]);
}

export async function decider(cx: Base, id: number, messageId: number, accepter: boolean): Promise<void> {
  await cx.withTransactionAsync(async () => {
    const m = await cx.getFirstAsync<{ proposition: string }>('SELECT proposition FROM message_chat WHERE id = ? AND offre_id = ? AND decision IS NULL AND proposition IS NOT NULL', [messageId, id]);
    if (!m) throw new Error('Cette proposition a déjà reçu une réponse.');
    await cx.runAsync('UPDATE message_chat SET decision = ? WHERE id = ?', [accepter ? 'acceptee' : 'refusee', messageId]);
    if (accepter) await ajouterVersion(cx, id, JSON.parse(m.proposition), 'chat');
  });
}

// Envoi et suivi

/** Noté avant d'ouvrir l'application mail : même si le téléphone la ferme, la question sera posée au retour. */
export async function envoiCommence(cx: Base, id: number, destinataire: string): Promise<void> {
  await creer(cx, id);
  await cx.runAsync("UPDATE candidature SET envoi = 'en_cours', destinataire = ? WHERE offre_id = ?", [destinataire, id]);
}

export async function changerEtat(cx: Base, id: number, etat: Etat): Promise<void> {
  await creer(cx, id);
  const [t, avant] = [maintenant(), etat === 'a_postuler'];
  // La relance est proposée une semaine après l'envoi, et seulement tant qu'il n'y a pas de réponse.
  await cx.runAsync(
    `UPDATE candidature SET etat = ?, modifiee_le = ?, envoyee_le = ${avant ? 'NULL' : 'COALESCE(envoyee_le, ?)'}, envoi = ?, relance_le = ? WHERE offre_id = ?`,
    [etat, t, ...(avant ? [] : [t]), avant ? '' : 'fait', etat === 'envoyee' ? iso(Date.now() + RELANCE) : null, id],
  );
}

export async function noterCandidature(cx: Base, id: number, note: string): Promise<void> {
  await creer(cx, id);
  await cx.runAsync('UPDATE candidature SET note = ? WHERE offre_id = ?', [note.trim(), id]);
}

/** Seulement avant l'envoi : une candidature partie reste dans le suivi. */
export async function retirer(cx: Base, id: number): Promise<void> {
  const { changes } = await cx.runAsync("DELETE FROM candidature WHERE offre_id = ? AND etat = 'a_postuler' AND envoi = ''", [id]);
  if (!changes) throw new Error('Cette candidature est déjà partie : elle reste dans ton suivi.');
}
