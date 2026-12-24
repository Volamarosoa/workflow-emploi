// Offres, scores, notes et profil : tout est calculé et gardé sur le téléphone.
import type { SQLiteDatabase } from 'expo-sqlite';

import type { Offre, Score, Source, Synchro } from '../types';
import { suivi } from './candidature.ts';
import { MOTIFS } from './competences.ts';
import { noter, type ProfilComplet } from './score.ts';
import type { OffreRecue, Resultat } from './sources.ts';
import { dateLimite, htmlVersTexte, iso, normaliser } from './texte.ts';

/** Ce que le moteur demande à la base. Les tests lui donnent celle de Node. */
export type Base = Pick<SQLiteDatabase, 'execAsync' | 'runAsync' | 'getFirstAsync' | 'getAllAsync' | 'withTransactionAsync'>;

const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS info (cle TEXT PRIMARY KEY NOT NULL, valeur TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS offre (
  id INTEGER PRIMARY KEY,
  cle TEXT NOT NULL UNIQUE,
  titre TEXT NOT NULL,
  entreprise TEXT NOT NULL,
  description TEXT NOT NULL,
  lieu TEXT NOT NULL DEFAULT '',
  eligible TEXT NOT NULL CHECK (eligible IN ('oui', 'non', 'inconnu')),
  contrat TEXT NOT NULL DEFAULT '',
  publiee_le TEXT,
  fin_annonce TEXT,
  date_limite TEXT,
  vue_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS offre_source (
  offre_id INTEGER NOT NULL REFERENCES offre(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  url TEXT NOT NULL,
  PRIMARY KEY (offre_id, source)
);
-- Une offre sans ligne ici attend son calcul.
CREATE TABLE IF NOT EXISTS score (
  offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE,
  total INTEGER NOT NULL,
  detail TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS retour (
  offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE,
  pertinente INTEGER NOT NULL CHECK (pertinente IN (0, 1)),
  note_le TEXT NOT NULL
);
-- Les 50 offres qui servent à mesurer le tri : fixées une fois, pour comparer les réglages sur le même jeu.
CREATE TABLE IF NOT EXISTS echantillon (offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS collecte (
  source TEXT PRIMARY KEY NOT NULL,
  faite_le TEXT NOT NULL,
  recues INTEGER NOT NULL,
  erreur TEXT,
  reussie_le TEXT
);
CREATE TABLE IF NOT EXISTS candidature (
  offre_id INTEGER PRIMARY KEY REFERENCES offre(id) ON DELETE CASCADE,
  etat TEXT NOT NULL DEFAULT 'a_postuler' CHECK (etat IN ('a_postuler', 'envoyee', 'relance', 'entretien', 'refus', 'acceptee')),
  destinataire TEXT NOT NULL DEFAULT '',
  -- 'en_cours' : l'application mail a été ouverte, il reste à dire si le mail est parti.
  envoi TEXT NOT NULL DEFAULT '' CHECK (envoi IN ('', 'en_cours', 'fait')),
  envoyee_le TEXT,
  relance_le TEXT,
  note TEXT NOT NULL DEFAULT '',
  modifiee_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS brouillon_version (
  id INTEGER PRIMARY KEY,
  offre_id INTEGER NOT NULL REFERENCES candidature(offre_id) ON DELETE CASCADE,
  objet TEXT NOT NULL,
  mail TEXT NOT NULL,
  lettre TEXT NOT NULL,
  origine TEXT NOT NULL CHECK (origine IN ('claude', 'chat', 'toi')),
  creee_le TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS message_chat (
  id INTEGER PRIMARY KEY,
  offre_id INTEGER NOT NULL REFERENCES candidature(offre_id) ON DELETE CASCADE,
  demande TEXT NOT NULL,
  reponse TEXT NOT NULL,
  proposition TEXT,
  decision TEXT CHECK (decision IN ('acceptee', 'refusee')),
  creee_le TEXT NOT NULL
);
-- Dollars dépensés par appel à Claude, pour le plafond du mois.
CREATE TABLE IF NOT EXISTS appel_ia (fait_le TEXT NOT NULL, cout REAL NOT NULL);
-- contenu : le PDF en base64, à joindre aux mails. texte : ce que Claude lit pour rédiger.
CREATE TABLE IF NOT EXISTS cv (nom TEXT PRIMARY KEY NOT NULL, texte TEXT NOT NULL DEFAULT '', contenu TEXT);
`;

const JOUR = 24 * 3600 * 1000;
export const maintenant = () => iso(Date.now());

export const preparer = (cx: Base) => cx.execAsync(SCHEMA);

export async function lireInfo<T>(cx: Base, cle: string): Promise<T | null> {
  const l = await cx.getFirstAsync<{ valeur: string }>('SELECT valeur FROM info WHERE cle = ?', [cle]);
  return l ? (JSON.parse(l.valeur) as T) : null;
}
export const ecrireInfo = (cx: Base, cle: string, valeur: unknown) => cx.runAsync('INSERT OR REPLACE INTO info VALUES (?, ?)', [cle, JSON.stringify(valeur)]);

export async function lireProfil(cx: Base): Promise<ProfilComplet> {
  const p = await lireInfo<ProfilComplet>(cx, 'profil');
  if (!p) throw new Error('Ton profil est absent de ce téléphone.');
  return p;
}

// Offres

/** Ignore ce qui varie d'une republication à l'autre : « | Remote - Contract ». */
export function cleOffre(entreprise: string, titre: string): string {
  const t = normaliser(titre.split('|')[0]).replace(/\b(remote|global|worldwide|contract|h f|f h|m f d)\b/g, ' ');
  return `${normaliser(entreprise)}|${t.split(/\s+/).filter(Boolean).join(' ')}`;
}

/** Ajoute l'offre, ou complète celle qui a la même entreprise et le même titre. */
async function enregistrer(cx: Base, o: OffreRecue): Promise<number> {
  const cle = cleOffre(o.entreprise, o.titre);
  // Fermée depuis Madagascar : on la garde pour la reconnaître ailleurs, sans son texte, qui ne sera jamais lu.
  const description = o.eligible === 'non' ? '' : o.description;
  const avant = await cx.getFirstAsync<{ id: number; description: string; eligible: string }>('SELECT id, description, eligible FROM offre WHERE cle = ?', [cle]);
  // Une même offre peut être ouverte à Madagascar sur un site et muette sur un
  // autre : « oui » l'emporte, puis « non », puis « inconnu ».
  await cx.runAsync(
    `INSERT INTO offre (cle, titre, entreprise, description, lieu, eligible, contrat, publiee_le, fin_annonce, date_limite, vue_le)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (cle) DO UPDATE SET
       description = CASE WHEN length(excluded.description) > length(description) THEN excluded.description ELSE description END,
       lieu = CASE WHEN lieu = '' THEN excluded.lieu ELSE lieu END,
       contrat = CASE WHEN contrat = '' THEN excluded.contrat ELSE contrat END,
       eligible = CASE WHEN 'oui' IN (eligible, excluded.eligible) THEN 'oui' WHEN 'non' IN (eligible, excluded.eligible) THEN 'non' ELSE 'inconnu' END,
       publiee_le = COALESCE(max(publiee_le, excluded.publiee_le), publiee_le, excluded.publiee_le),
       fin_annonce = COALESCE(max(fin_annonce, excluded.fin_annonce), fin_annonce, excluded.fin_annonce),
       date_limite = COALESCE(excluded.date_limite, date_limite),
       vue_le = excluded.vue_le`,
    [cle, o.titre, o.entreprise, description, o.lieu, o.eligible, o.contrat, o.publiee_le, o.fin_annonce, o.date_limite, maintenant()],
  );
  const apres = (await cx.getFirstAsync<{ id: number; description: string; eligible: string }>('SELECT id, description, eligible FROM offre WHERE cle = ?', [cle]))!;
  if (avant && (avant.description !== apres.description || avant.eligible !== apres.eligible)) await cx.runAsync('DELETE FROM score WHERE offre_id = ?', [apres.id]);
  await cx.runAsync('INSERT INTO offre_source VALUES (?, ?, ?) ON CONFLICT (offre_id, source) DO UPDATE SET url = excluded.url', [apres.id, o.source, o.url]);
  return apres.id;
}

/** Note les offres sans score. Rend la main à l'écran entre deux lots : le calcul complet prend plusieurs secondes. */
export async function noterManquantes(cx: Base): Promise<number> {
  const profil = await lireProfil(cx);
  // Les offres fermées à Madagascar ne sont jamais affichées : inutile de les noter.
  const offres = await cx.getAllAsync<Offre>("SELECT * FROM offre WHERE eligible != 'non' AND id NOT IN (SELECT offre_id FROM score)");
  for (let i = 0; i < offres.length; i += 5) {
    const scores = offres.slice(i, i + 5).map((o): [number, Score] => [o.id, noter(o, profil)]);
    await cx.withTransactionAsync(async () => {
      for (const [id, s] of scores) await cx.runAsync('INSERT OR REPLACE INTO score VALUES (?, ?, ?)', [id, s.total, JSON.stringify(s)]);
    });
    await new Promise((r) => setTimeout(r));
  }
  return offres.length;
}

/** Date de la dernière lecture réussie de chaque site, avec trois jours de marge pour les annonces publiées en retard. */
export async function dejaLu(cx: Base): Promise<Record<string, string>> {
  const l = await cx.getAllAsync<{ source: string; reussie_le: string }>('SELECT source, reussie_le FROM collecte WHERE reussie_le IS NOT NULL');
  return Object.fromEntries(l.map((x) => [x.source, iso(Date.parse(x.reussie_le) - 3 * JOUR)]));
}

export async function derniereCollecte(cx: Base): Promise<string | null> {
  return (await cx.getFirstAsync<{ d: string | null }>('SELECT max(reussie_le) AS d FROM collecte'))?.d ?? null;
}

/** Enregistre ce que les sites ont répondu, puis note les nouveautés. */
export async function ranger(cx: Base, resultats: Resultat[]): Promise<void> {
  await cx.withTransactionAsync(async () => {
    for (const { source, offres, erreur } of resultats) {
      for (const o of offres) await enregistrer(cx, o);
      const t = maintenant();
      await cx.runAsync(
        `INSERT INTO collecte VALUES (?, ?, ?, ?, ?) ON CONFLICT (source) DO UPDATE SET
         faite_le = excluded.faite_le, recues = excluded.recues, erreur = excluded.erreur, reussie_le = COALESCE(excluded.reussie_le, reussie_le)`,
        [source, t, offres.length, erreur, erreur ? null : t],
      );
    }
    // Plus proposée depuis deux mois, et rien ne la relie à toi : elle ne ferait que prendre de la place.
    await cx.runAsync(
      `DELETE FROM offre WHERE vue_le < ? AND id NOT IN (SELECT offre_id FROM retour) AND id NOT IN (SELECT offre_id FROM candidature)
       AND id NOT IN (SELECT offre_id FROM echantillon) AND id NOT IN (SELECT offre_id FROM offre_source WHERE source = 'Ajout manuel')`,
      [iso(Date.now() - 60 * JOUR)],
    );
  });
  await noterManquantes(cx);
}

export type NouvelleOffre = { titre: string; entreprise: string; url: string; lieu: string; texte: string; publiee_le?: string; fin_annonce?: string; offre_id?: number };

export async function ajouter(cx: Base, a: NouvelleOffre): Promise<number> {
  const description = htmlVersTexte(a.texte);
  const o: OffreRecue = {
    source: 'Ajout manuel', url: a.url, titre: a.titre, entreprise: a.entreprise, description, lieu: a.lieu, eligible: 'oui', contrat: '',
    publiee_le: a.publiee_le ?? null, fin_annonce: a.fin_annonce ?? null, date_limite: dateLimite(description),
  };
  let id = a.offre_id;
  await cx.withTransactionAsync(async () => {
    if (id === undefined) {
      id = await enregistrer(cx, o);
      return;
    }
    // Offre reçue sans son annonce : la clé ne change pas, pour la reconnaître si elle revient.
    await cx.runAsync(
      `UPDATE offre SET titre = ?, entreprise = ?, description = ?, lieu = ?, publiee_le = COALESCE(?, publiee_le),
       fin_annonce = COALESCE(?, fin_annonce), date_limite = COALESCE(?, date_limite) WHERE id = ?`,
      [o.titre, o.entreprise, o.description, o.lieu, o.publiee_le, o.fin_annonce, o.date_limite, id],
    );
    await cx.runAsync('DELETE FROM score WHERE offre_id = ?', [id]);
  });
  await noterManquantes(cx);
  return id!;
}

export async function retour(cx: Base, id: number, pertinente: boolean | null): Promise<void> {
  if (pertinente === null) await cx.runAsync('DELETE FROM retour WHERE offre_id = ?', [id]);
  else await cx.runAsync('INSERT OR REPLACE INTO retour VALUES (?, ?, ?)', [id, Number(pertinente), maintenant()]);
}

// Listes

type Ligne = Omit<Offre, 'score' | 'liens' | 'pertinente'> & { detail: string; pertinente: number | null };

async function lister(cx: Base, condition: string, parametres: Record<string, string>): Promise<Offre[]> {
  const lignes = await cx.getAllAsync<Ligne>(
    `SELECT * FROM (
       SELECT o.id, o.titre, o.entreprise, o.description, o.lieu, o.eligible, o.contrat, o.publiee_le, o.fin_annonce, o.date_limite, o.vue_le,
              s.total, s.detail, r.pertinente,
              CASE WHEN o.date_limite IS NULL OR o.fin_annonce < o.date_limite THEN o.fin_annonce ELSE o.date_limite END AS echeance
       FROM offre o JOIN score s ON s.offre_id = o.id LEFT JOIN retour r ON r.offre_id = o.id
       WHERE o.eligible != 'non')
     WHERE ${condition}
     ORDER BY total DESC, publiee_le DESC, id`,
    parametres,
  );
  const liens = new Map<number, Offre['liens']>();
  for (const l of await cx.getAllAsync<{ offre_id: number; source: string; url: string }>('SELECT * FROM offre_source ORDER BY source')) {
    liens.set(l.offre_id, [...(liens.get(l.offre_id) ?? []), { source: l.source, url: l.url }]);
  }
  return lignes.map((l) => ({
    id: l.id, titre: l.titre, entreprise: l.entreprise, description: l.description, lieu: l.lieu, eligible: l.eligible, contrat: l.contrat,
    publiee_le: l.publiee_le, fin_annonce: l.fin_annonce, date_limite: l.date_limite, echeance: l.echeance,
    pertinente: l.pertinente === null ? null : !!l.pertinente, score: JSON.parse(l.detail) as Score, liens: liens.get(l.id) ?? [],
  }));
}

// Une offre sans annonce n'a pas de date de fin : elle disparaît après 3 semaines.
const OUVERTE = "((echeance IS NULL OR echeance >= $maintenant) AND (description != '' OR vue_le >= $ancienne))";
const dates = () => ({ $maintenant: maintenant(), $ancienne: iso(Date.now() - 21 * JOUR) });

/** Les offres qui servent à mesurer le tri, de la meilleure à la moins bonne. */
async function echantillon(cx: Base): Promise<Offre[]> {
  if (await cx.getFirstAsync('SELECT 1 FROM echantillon LIMIT 1')) {
    // Une offre déjà notée compte encore après son expiration.
    return lister(cx, `id IN (SELECT offre_id FROM echantillon) AND (pertinente IS NOT NULL OR (description != '' AND ${OUVERTE}))`, dates());
  }
  const toutes = await lister(cx, `description != '' AND ${OUVERTE}`, dates());
  // 30 offres du haut, et 20 réparties dans le reste pour repérer les bonnes offres mal classées.
  const reste = toutes.slice(30);
  const pas = Math.max(1, Math.floor(reste.length / 20));
  const choisies = [...toutes.slice(0, 30), ...reste.filter((_, i) => i % pas === 0).slice(0, 20)];
  if (choisies.length === 50) {
    await cx.withTransactionAsync(async () => {
      for (const o of choisies) await cx.runAsync('INSERT OR IGNORE INTO echantillon VALUES (?)', [o.id]);
    });
  }
  return choisies;
}

/** Tout ce que les écrans affichent. Rend null tant que l'application n'a pas de profil. */
export async function synchro(cx: Base): Promise<Synchro | null> {
  const p = await lireInfo<ProfilComplet>(cx, 'profil');
  if (!p) return null;
  const aNoter = await echantillon(cx);
  const melange = (o: Offre) => (o.id * 7919) % 10007;
  return {
    faite_le: await derniereCollecte(cx),
    offres: await lister(cx, `${OUVERTE} OR pertinente IS NOT NULL AND id IN (SELECT offre_id FROM echantillon)`, dates()),
    // Celles qui restent d'abord, dans un ordre fixe qui ne trahit pas le score : il influencerait la note.
    a_noter: aNoter.sort((a, b) => Number(a.pertinente !== null) - Number(b.pertinente !== null) || melange(a) - melange(b)).map((o) => o.id),
    sources: await cx.getAllAsync<Source>('SELECT source, faite_le, recues, erreur FROM collecte ORDER BY source'),
    profil: {
      personnel: (await lireInfo<boolean>(cx, 'personnel')) ?? false,
      pays: p.pays, annees_experience: p.annees_experience, langues: p.langues,
      cibles: Object.entries(p.cibles).map(([nom, c]) => ({ nom, cv: c.cv, active: c.active !== false })),
      competences: Object.entries(p.competences).map(([nom, preuve]) => ({ nom, preuve })),
      connues: [...MOTIFS.keys()].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)),
      identite: { nom: '', telephone: '', email: '', liens: [], ...p.identite },
    },
    cvs: (await cx.getAllAsync<{ nom: string; texte: string; fichier: number }>('SELECT nom, texte, contenu IS NOT NULL AS fichier FROM cv')).map((c) => ({ ...c, fichier: !!c.fichier })),
    candidatures: await suivi(cx),
  };
}

// Profil

export type Reglage = { annees: number; competences: Record<string, string>; cibles: string[] };

async function garderProfil(cx: Base, p: ProfilComplet): Promise<void> {
  await cx.runAsync("INSERT OR REPLACE INTO info SELECT 'profil_precedent', valeur FROM info WHERE cle = 'profil'");
  await ecrireInfo(cx, 'profil', p);
}

/** Remplace ce qui se règle dans l'application, garde le reste, puis recalcule tous les scores. */
export async function modifierProfil(cx: Base, r: Reglage): Promise<void> {
  const p = await lireProfil(cx);
  if (!r.cibles.length || r.cibles.some((c) => !Object.hasOwn(p.cibles, c))) throw new Error('Garde au moins un métier de ton profil.');
  if (!Object.keys(r.competences).length) throw new Error('Garde au moins une compétence.');
  const cibles = Object.fromEntries(Object.entries(p.cibles).map(([n, c]) => [n, { ...c, active: r.cibles.includes(n) }]));
  await cx.withTransactionAsync(async () => {
    await garderProfil(cx, { ...p, annees_experience: r.annees, competences: r.competences, cibles });
    await ecrireInfo(cx, 'personnel', true);
    await cx.runAsync('DELETE FROM score');
  });
  await noterManquantes(cx);
}

export type Identite = { nom: string; telephone: string; email: string; liens: string[] };

export async function modifierIdentite(cx: Base, identite: Identite): Promise<void> {
  const p = await lireProfil(cx);
  await cx.withTransactionAsync(async () => {
    await garderProfil(cx, { ...p, identite });
    await ecrireInfo(cx, 'personnel', true);
  });
}

/** Sans mail ni téléphone : Claude n'en a pas besoin pour rédiger. */
export const sansCoordonnees = (t: string) => t.replace(/[\w.+-]+@[\w-]+\.[\w.-]+|\+\d[\d ]{8,}\d/g, '');

/** `fichier` absent : seul le texte lu par Claude change. */
export async function modifierCv(cx: Base, cible: string, c: { texte: string; fichier?: { nom: string; contenu: string } }): Promise<void> {
  const p = await lireProfil(cx);
  const ancien = p.cibles[cible].cv;
  const nom = c.fichier?.nom ?? ancien;
  await cx.withTransactionAsync(async () => {
    await cx.runAsync(
      'INSERT INTO cv VALUES (?, ?, ?) ON CONFLICT (nom) DO UPDATE SET texte = excluded.texte, contenu = COALESCE(excluded.contenu, contenu)',
      [nom, sansCoordonnees(c.texte), c.fichier?.contenu ?? null],
    );
    const cibles = { ...p.cibles, [cible]: { ...p.cibles[cible], cv: nom } };
    await garderProfil(cx, { ...p, cibles });
    if (!Object.values(cibles).some((x) => x.cv === ancien)) await cx.runAsync('DELETE FROM cv WHERE nom = ?', [ancien]);
  });
}

// Sauvegarde

/** Tables dans l'ordre où elles dépendent les unes des autres. Les scores se recalculent, mais les garder évite l'attente. */
const TABLES: Record<string, string[]> = {
  offre: ['id', 'cle', 'titre', 'entreprise', 'description', 'lieu', 'eligible', 'contrat', 'publiee_le', 'fin_annonce', 'date_limite', 'vue_le'],
  offre_source: ['offre_id', 'source', 'url'],
  score: ['offre_id', 'total', 'detail'],
  retour: ['offre_id', 'pertinente', 'note_le'],
  echantillon: ['offre_id'],
  collecte: ['source', 'faite_le', 'recues', 'erreur', 'reussie_le'],
  candidature: ['offre_id', 'etat', 'destinataire', 'envoi', 'envoyee_le', 'relance_le', 'note', 'modifiee_le'],
  brouillon_version: ['id', 'offre_id', 'objet', 'mail', 'lettre', 'origine', 'creee_le'],
  message_chat: ['id', 'offre_id', 'demande', 'reponse', 'proposition', 'decision', 'creee_le'],
  cv: ['nom', 'texte', 'contenu'],
};
type Cellule = string | number | null;
export type Sauvegarde = { format: 'workflow-emploi'; version: 1; faite_le: string; profil: ProfilComplet; tables: Record<string, Cellule[][]> };

export async function sauvegarder(cx: Base): Promise<Sauvegarde> {
  const tables: Sauvegarde['tables'] = {};
  for (const [t, colonnes] of Object.entries(TABLES)) {
    const lignes = await cx.getAllAsync<Record<string, Cellule>>(`SELECT ${colonnes.join(', ')} FROM ${t}`);
    tables[t] = lignes.map((l) => colonnes.map((c) => l[c]));
  }
  return { format: 'workflow-emploi', version: 1, faite_le: maintenant(), profil: await lireProfil(cx), tables };
}

export function lireSauvegarde(texte: string): Sauvegarde {
  let s: Sauvegarde | null = null;
  try {
    s = JSON.parse(texte.replace(/^\ufeff/, ''));
  } catch {
    // Le message ci-dessous convient aussi à un fichier illisible.
  }
  const correcte = s?.format === 'workflow-emploi' && s.version === 1 && s.profil?.competences && Object.keys(s.profil.cibles ?? {}).length > 0 && s.profil.langues &&
    Object.entries(TABLES).every(([t, colonnes]) => Array.isArray(s?.tables?.[t]) && s.tables[t].every((l) => Array.isArray(l) && l.length === colonnes.length));
  if (!correcte) throw new Error("Ce fichier n'est pas une sauvegarde de l'application. Choisis « mes-donnees-emploi.json ».");
  return s!;
}

/** Remplace tout le contenu de l'application. Tout ou rien : une erreur laisse les anciennes données intactes. */
export async function restaurer(cx: Base, s: Sauvegarde): Promise<void> {
  await cx.withTransactionAsync(async () => {
    for (const t of Object.keys(TABLES).reverse()) await cx.runAsync(`DELETE FROM ${t}`);
    for (const [t, colonnes] of Object.entries(TABLES)) {
      const requete = `INSERT INTO ${t} (${colonnes.join(', ')}) VALUES (${colonnes.map(() => '?').join(', ')})`;
      for (const l of s.tables[t]) await cx.runAsync(requete, l);
    }
    await ecrireInfo(cx, 'profil', s.profil);
    await ecrireInfo(cx, 'personnel', true);
  });
  await noterManquantes(cx);
}
