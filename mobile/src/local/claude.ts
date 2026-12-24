// Appel direct à l'API Claude depuis le téléphone. Claude n'a aucun outil : il rend du texte, rien d'autre.
// En HTTPS sans bibliothèque : celle d'Anthropic ne prend pas en charge React Native.
import type { Base } from './moteur.ts';
import { iso } from './texte.ts';

const API = 'https://api.anthropic.com/v1';
const MODELE = 'claude-opus-5-6';
/** Dollars par million de jetons : lus, écrits. Les autres modèles sont ceux que l'API peut choisir en secours. */
const PRIX: Record<string, [number, number]> = { 'claude-opus-5-6': [4, 20], 'claude-opus-5-5': [4, 20] };
const PRIX_SECOURS: [number, number] = [5, 25];
export const PLAFOND = 5;
const ATTENTE = 180 * 1000;

export type Demande = { systeme: string; demande: string; schema: object };
type Reponse = {
  model: string;
  stop_reason: string;
  content: { type: string; text?: string }[];
  usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };
};

async function contacter(chemin: string, cle: string, corps?: object): Promise<Response> {
  const arret = new AbortController();
  const minuteur = setTimeout(() => arret.abort(), ATTENTE);
  try {
    const r = await fetch(`${API}/${chemin}`, {
      method: corps ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-api-key': cle, 'anthropic-version': '2026-10-21', ...(corps ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) },
      body: corps && JSON.stringify(corps),
      signal: arret.signal,
    });
    if (r.ok) return r;
    const detail = await r.text().catch(() => '');
    if (/credit balance/i.test(detail)) throw new ErreurClaude("Ton compte API Claude n'a plus de crédit. Ajoute-en, ou active ceux de ton abonnement, puis réessaie.");
    if (r.status === 401) throw new ErreurClaude('Cette clé Claude est refusée. Vérifie-la dans « Mon profil ».');
    if (r.status === 403) throw new ErreurClaude("Cette clé n'a pas le droit d'utiliser Claude. Crée une clé pour un espace de travail de ta console Claude.");
    if (r.status === 429) throw new ErreurClaude('Trop de demandes pour le moment. Réessaie dans une minute.');
    if (r.status >= 500) throw new ErreurClaude('Claude est surchargé ou en panne. Réessaie dans un moment.');
    throw new ErreurClaude(`Claude n'a pas accepté la demande (erreur ${r.status}).`);
  } catch (e) {
    if (e instanceof ErreurClaude) throw e;
    throw new ErreurClaude("La connexion avec Claude a été coupée. Vérifie Internet et garde l'application ouverte pendant la réponse.");
  } finally {
    clearTimeout(minuteur);
  }
}

export class ErreurClaude extends Error {}

/** Lit la liste des modèles : c'est gratuit et cela suffit pour savoir si la clé est acceptée. */
export async function verifierCle(cle: string): Promise<void> {
  await contacter('models?limit=1', cle);
}

function cout({ model, usage: u }: Reponse): number {
  const [lu, ecrit] = PRIX[model] ?? PRIX_SECOURS;
  // Relire le cache coûte encore moins que 10 % : l'estimation est donc un peu haute, jamais basse.
  return ((u.input_tokens + 1.25 * (u.cache_creation_input_tokens ?? 0) + 0.1 * (u.cache_read_input_tokens ?? 0)) * lu + u.output_tokens * ecrit) / 1e6;
}

/** `noter` reçoit le coût dès la réponse, même si elle est inutilisable : elle a été payée. */
export async function appeler<T>(cle: string, d: Demande, noter: (dollars: number) => Promise<void>): Promise<T> {
  const r = await contacter('messages', cle, {
    model: MODELE,
    max_tokens: 16000,
    system: [{ type: 'text', text: d.systeme, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: d.demande }],
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: d.schema } },
    fallbacks: 'default',
  });
  const m = (await r.json().catch(() => null)) as Reponse | null;
  if (!m?.usage) throw new ErreurClaude('La réponse de Claude est arrivée incomplète. Réessaie.');
  await noter(cout(m));
  if (m.stop_reason === 'refusal') throw new ErreurClaude('Claude a refusé cette demande.');
  try {
    if (m.stop_reason !== 'end_turn') throw new Error();
    return JSON.parse(m.content.filter((b) => b.type === 'text').at(-1)!.text!) as T;
  } catch {
    throw new ErreurClaude('La réponse de Claude est incomplète. Réessaie.');
  }
}

// Dépenses, gardées sur le téléphone

export async function depense(cx: Base): Promise<number> {
  const d = new Date();
  const debut = iso(new Date(d.getFullYear(), d.getMonth(), 1).getTime());
  return (await cx.getFirstAsync<{ total: number }>('SELECT COALESCE(sum(cout), 0) AS total FROM appel_ia WHERE fait_le >= ?', [debut]))!.total;
}

export const noterDepense = async (cx: Base, dollars: number) => void (await cx.runAsync('INSERT INTO appel_ia (fait_le, cout) VALUES (?, ?)', [iso(Date.now()), dollars]));

export async function verifierPlafond(cx: Base): Promise<void> {
  if ((await depense(cx)) >= PLAFOND) throw new ErreurClaude(`Le plafond de ${PLAFOND} $ pour ce mois est atteint. Rien n'a été envoyé. Tu peux continuer gratuitement avec ton application Claude.`);
}
