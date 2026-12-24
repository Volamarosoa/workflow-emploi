"""Nettoyage de texte, langue et dates."""
import html
import re
import unicodedata
from datetime import datetime, timedelta, timezone

MOIS = {m: i for i, noms in enumerate([
    ("janvier", "january", "jan"), ("fevrier", "february", "feb"), ("mars", "march", "mar"),
    ("avril", "april", "apr"), ("mai", "may"), ("juin", "june", "jun"),
    ("juillet", "july", "jul"), ("aout", "august", "aug"),
    ("septembre", "september", "sept", "sep"), ("octobre", "october", "oct"),
    ("novembre", "november", "nov"), ("decembre", "december", "dec")], 1) for m in noms}


def sans_accents(t: str) -> str:
    if t.isascii():
        return t
    return "".join(c for c in unicodedata.normalize("NFD", t) if not unicodedata.combining(c))


def normaliser(t: str) -> str:
    return re.sub(r"[^a-z0-9+#]+", " ", sans_accents(t).lower()).strip()


def html_vers_texte(t: str) -> str:
    """Garde les retours à la ligne : ils servent à repérer les rubriques."""
    t = html.unescape(t or "")
    if "â\x80" in t:  # UTF-8 relu en Latin-1 par la source : « Weâ\x80\x99re »
        t = re.sub(r"[\x80-\xff]{2,}", lambda m: m.group(0).encode("latin-1").decode("utf-8", "ignore"), t)
    t = re.sub(r"[\u200b-\u200d\ufeff]", "", t)
    t = re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", t)
    t = re.sub(r"(?i)<br\s*/?>|</?(p|li|ul|ol|div|h[1-6]|tr)\b[^>]*>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    lignes = (re.sub(r"\s+", " ", ligne).strip() for ligne in t.split("\n"))
    return "\n".join(ligne for ligne in lignes if ligne)


MOTS_LANGUE = {
    "fr": "le la les des et une pour vous nous dans avec est sur votre".split(),
    "en": "the and to of you we for with our in is are your will".split(),
    "de": "und die der das wir mit für sie ist ein eine auf".split(),
    "es": "el los las para con una del por que nuestro en y".split(),
    "pt": "os uma para com você não nossa em do da e que".split(),
}


def langue(t: str) -> str:
    mots = re.findall(r"[^\W\d_]+", t.lower())
    if len(mots) < 15:
        return "?"
    notes = {l: sum(m in liste for m in mots) for l, liste in MOTS_LANGUE.items()}
    return max(notes, key=notes.get)


def lire_date(v) -> datetime | None:
    if v in (None, "", 0):
        return None
    try:
        if isinstance(v, (int, float)) or str(v).isdigit():
            return datetime.fromtimestamp(int(v), timezone.utc)
        d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except (ValueError, OSError, OverflowError):
        return None


ANNONCE = (r"(?:date limite|cloture des candidatures|candidatures? (?:jusqu'?\s?au|avant le)|postulez? avant le|"
           r"application deadline|closing date|deadline to apply|apply (?:by|before)|applications? close)")
DATE = (r"(?:(?P<j1>\d{1,2})[/.](?P<m1>\d{1,2})[/.](?P<a1>\d{4})|(?P<a2>\d{4})-(?P<m2>\d{2})-(?P<j2>\d{2})|"
        r"(?P<j3>\d{1,2})(?:er|st|nd|rd|th)?\s+(?:of\s+)?(?P<m3>[a-z]+)\.?,?\s+(?P<a3>\d{4})|"
        r"(?P<m4>[a-z]+)\.?\s+(?P<j4>\d{1,2})(?:st|nd|rd|th)?,?\s+(?P<a4>\d{4}))")


def date_limite(t: str) -> datetime | None:
    """Date limite écrite dans l'annonce. Sans date complète, on ne devine pas."""
    m = re.search(ANNONCE + r"[^\n\d]{0,40}?" + DATE, sans_accents(t).lower().replace("’", "'"))
    if not m:
        return None
    g = m.groupdict()
    for i in "1234":
        if g["j" + i]:
            mois = g["m" + i]
            mois = int(mois) if mois.isdigit() else MOIS.get(mois)
            try:
                # Fin de la journée indiquée.
                return datetime(int(g["a" + i]), mois, int(g["j" + i]), tzinfo=timezone.utc) \
                    + timedelta(hours=23, minutes=59)
            except (TypeError, ValueError):
                return None
    return None
