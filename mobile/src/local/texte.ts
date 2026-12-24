// Nettoyage de texte, langue et dates.
import { decodeHTML } from 'entities';

const MOIS = new Map(
  [
    ['janvier', 'january', 'jan'], ['fevrier', 'february', 'feb'], ['mars', 'march', 'mar'], ['avril', 'april', 'apr'],
    ['mai', 'may'], ['juin', 'june', 'jun'], ['juillet', 'july', 'jul'], ['aout', 'august', 'aug'],
    ['septembre', 'september', 'sept', 'sep'], ['octobre', 'october', 'oct'], ['novembre', 'november', 'nov'], ['decembre', 'december', 'dec'],
  ].flatMap((noms, i) => noms.map((n): [string, number] => [n, i + 1])),
);

export const sansAccents = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const normaliser = (t: string) => sansAccents(t).toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim();

/** Garde les retours à la ligne : ils servent à repérer les rubriques. */
export function htmlVersTexte(source: string | null | undefined): string {
  let t = decodeHTML(source ?? '');
  if (t.includes('â\x80')) {
    // UTF-8 relu en Latin-1 par la source : « Weâ\x80\x99re »
    t = t.replace(/[\x80-\xff]{2,}/g, (mal) =>
      mal
        .replace(/[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}|[\xf0-\xf4][\x80-\xbf]{3}|([\s\S])/g, (octets, perdu?: string) => {
          if (perdu) return '';
          try {
            return decodeURIComponent([...octets].map((o) => `%${o.charCodeAt(0).toString(16)}`).join(''));
          } catch {
            return '';
          }
        }),
    );
  }
  t = t
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/?(p|li|ul|ol|div|h[1-6]|tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHTML(t).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

const MOTS_LANGUE = Object.entries({
  fr: 'le la les des et une pour vous nous dans avec est sur votre',
  en: 'the and to of you we for with our in is are your will',
  de: 'und die der das wir mit für sie ist ein eine auf',
  es: 'el los las para con una del por que nuestro en y',
  pt: 'os uma para com você não nossa em do da e que',
}).map(([l, mots]): [string, Set<string>] => [l, new Set(mots.split(' '))]);

export function langue(t: string): string {
  const mots = t.toLowerCase().match(/[a-z\u00aa\u00b5\u00ba\u00c0-\u1fff\u3040-\ud7ff]+/g) ?? [];
  if (mots.length < 15) return '?';
  let [meilleure, note] = ['?', -1];
  for (const [l, liste] of MOTS_LANGUE) {
    const n = mots.filter((m) => liste.has(m)).length;
    if (n > note) [meilleure, note] = [l, n];
  }
  return meilleure;
}

/** Toutes les dates sont gardées en UTC, dans un format comparable. */
export const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

const DATE_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;

/** Accepte un nombre de secondes ou une date ISO, avec ou sans fuseau (UTC par défaut). */
export function lireInstant(v: unknown): string | null {
  if (v === null || v === undefined || v === '' || v === 0) return null;
  const t = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(t)) {
    const ms = Math.trunc(Number(t)) * 1000;
    return ms < 253402300800000 ? iso(ms) : null;
  }
  const m = DATE_ISO.exec(t);
  if (!m) return null;
  const [a, mois, j, h, min, s] = m.slice(1, 7).map((x) => Number(x ?? 0));
  const d = new Date(Date.UTC(a, mois - 1, j, h, min, s));
  if (d.getUTCMonth() !== mois - 1 || d.getUTCDate() !== j) return null;
  const f = /^([+-])(\d{2}):?(\d{2})$/.exec(m[7] ?? '');
  const decalage = f ? (f[1] === '-' ? -1 : 1) * (Number(f[2]) * 60 + Number(f[3])) : 0;
  return iso(d.getTime() - decalage * 60000);
}

const LIMITE = new RegExp(
  "(?:date limite|cloture des candidatures|candidatures? (?:jusqu'?\\s?au|avant le)|postulez? avant le|" +
    'application deadline|closing date|deadline to apply|apply (?:by|before)|applications? close)' +
    '[^\\n\\d]{0,40}?' +
    '(?:(?<j1>\\d{1,2})[/.](?<m1>\\d{1,2})[/.](?<a1>\\d{4})|(?<a2>\\d{4})-(?<m2>\\d{2})-(?<j2>\\d{2})|' +
    '(?<j3>\\d{1,2})(?:er|st|nd|rd|th)?\\s+(?:of\\s+)?(?<m3>[a-z]+)\\.?,?\\s+(?<a3>\\d{4})|' +
    '(?<m4>[a-z]+)\\.?\\s+(?<j4>\\d{1,2})(?:st|nd|rd|th)?,?\\s+(?<a4>\\d{4}))',
);

/** Date limite écrite dans l'annonce, à la fin de la journée indiquée. Sans date complète, on ne devine pas. */
export function dateLimite(t: string): string | null {
  const g = LIMITE.exec(sansAccents(t).toLowerCase().replace(/’/g, "'"))?.groups;
  if (!g) return null;
  for (const i of ['1', '2', '3', '4']) {
    if (!g[`j${i}`]) continue;
    const [a, j, brut] = [Number(g[`a${i}`]), Number(g[`j${i}`]), g[`m${i}`]];
    const mois = /^\d+$/.test(brut) ? Number(brut) : MOIS.get(brut);
    if (!mois) return null;
    const d = new Date(Date.UTC(a, mois - 1, j, 23, 59));
    return d.getUTCMonth() === mois - 1 && d.getUTCDate() === j ? iso(d.getTime()) : null;
  }
  return null;
}
