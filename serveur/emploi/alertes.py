"""Offres reçues par mail : alertes LinkedIn, Indeed et France Travail.

Seuls les mails de ces expéditeurs sont demandés à Gmail. Aucun lien n'est ouvert et aucun site n'est
visité : un mail donne le poste, l'entreprise et le lieu, l'annonce complète reste à coller à la main.
"""
import re
from email import message_from_bytes, policy
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlsplit

from . import gmail
from .sources import eligibilite

NOM = "Alertes mail"
# LinkedIn : les deux adresses des alertes, pas celles des invitations ni des confirmations de candidature.
EXPEDITEURS = {
    "LinkedIn": ("jobalerts-noreply@linkedin.com", "jobs-listings@linkedin.com"),
    "Indeed": ("indeed.com", "indeedemail.com", "indeedmail.com"),
    "France Travail": ("francetravail.fr", "pole-emploi.fr"),
}
REQUETE = f"from:({' OR '.join(a for l in EXPEDITEURS.values() for a in l)}) newer_than:8d"

BOUTON = re.compile(r"(?i)^(view|see|apply|voir|postuler|consulter|d[ée]couvrir|save|enregistrer|unsubscribe|se d[ée]sabonner|"
                    r"easily apply|easy apply|candidature simplifi[ée]e)\b.{0,40}$")
VOIR = re.compile(r"(?i)^(view job|see job|apply now|voir (?:l['’]|cet |cette )?(?:offre|emploi|annonce)|postuler)\b.{0,20}$")
# Lignes qui accompagnent une offre sans être son entreprise ni son lieu.
BRUIT = re.compile(r"(?i)actively (?:hiring|recruiting)|recrute activement|alum|\bconnections?\b|\brelations?\b|early applicant|"
                   r"premiers candidats|promoted|sponsoris|\bago\b|il y a \d|just posted|^new!?$|^nouveau$|[€$£]|\d+ (?:applicants|candidats)")
OBJET = re.compile(r"^(?P<titre>.{3,150}?)\s+(?:@|chez|at)\s+(?P<entreprise>.{2,100})$")
BLOCS = {"p", "div", "br", "tr", "td", "th", "li", "ul", "table", "h1", "h2", "h3", "h4", "h5", "h6"}


class AlertesIllisibles(Exception):
    """Des mails contiennent des liens d'offres, mais leur présentation n'est pas reconnue."""


def _dans(hote: str, domaine: str) -> bool:
    return hote == domaine or hote.endswith("." + domaine)


def expediteur(de: str) -> str | None:
    # Toutes les adresses comptent, même celle écrite dans le nom : « alertes@linkedin.com <x@pirate.test> ».
    adresses = [a.lower() for a in gmail.adresses(de)]
    for source, permis in EXPEDITEURS.items():
        if adresses and all(any(a == p if "@" in p else _dans(a.rpartition("@")[2], p) for p in permis) for a in adresses):
            return source
    return None


def lien_offre(url: str) -> str | None:
    """Adresse de l'annonce, sans les paramètres qui identifient le destinataire du mail."""
    try:
        u = urlsplit(url.strip())
        hote = (u.hostname or "").lower()
    except ValueError:
        return None
    if u.scheme not in ("http", "https"):
        return None
    if _dans(hote, "linkedin.com") and (m := re.search(r"/jobs/view/(?:[^/?]*-)?(\d{6,})", u.path)):
        return f"https://www.linkedin.com/jobs/view/{m[1]}/"
    if _dans(hote, "indeed.com") and (jk := parse_qs(u.query).get("jk", [""])[0]) and re.fullmatch(r"\w{8,32}", jk):
        return f"https://{hote if u.path == '/viewjob' else 'www.indeed.com'}/viewjob?jk={jk}"
    if (_dans(hote, "francetravail.fr") or _dans(hote, "pole-emploi.fr")) and (m := re.search(r"/offres/recherche/detail/(\w+)", u.path)):
        return f"https://candidat.francetravail.fr/offres/recherche/detail/{m[1]}"
    return None


class _Lignes(HTMLParser):
    """Texte du mail, ligne par ligne, avec le lien que porte chaque ligne."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lignes, self.texte, self.lien, self.porte, self.cache = [], "", None, None, 0

    def finir(self):
        t = re.sub(r"[\u200b-\u200d\ufeff\u00ad]", "", self.texte)
        if t := re.sub(r"\s+", " ", t).strip():
            self.lignes.append((t, self.porte))
        self.texte, self.porte = "", None

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script", "title"):
            self.cache += 1
        elif tag == "a":
            self.lien = dict(attrs).get("href") or None
        elif tag in BLOCS:
            self.finir()

    def handle_endtag(self, tag):
        if tag in ("style", "script", "title"):
            self.cache = max(0, self.cache - 1)
        elif tag == "a":
            self.lien = None
        elif tag in BLOCS:
            self.finir()

    def handle_data(self, data):
        if not self.cache:
            self.texte += data
            if data.strip():
                self.porte = self.porte or self.lien


def _utile(ligne: str) -> bool:
    return len(re.findall(r"[^\W\d_]", ligne)) >= 2 and not BOUTON.match(ligne)


def _fiche(url: str, lignes: list[str]) -> dict | None:
    """Poste, puis entreprise et lieu, sur la même ligne ou sur deux."""
    lignes = [l for l in lignes if _utile(l)]
    lignes = lignes[:1] + [l for l in lignes[1:] if not BRUIT.search(l)]  # Un intitulé peut contenir « 45 k€ ».
    if len(lignes) < 2:
        return None
    titre, entreprise, lieu = lignes[0], lignes[1], lignes[2] if len(lignes) > 2 and len(lignes[2]) <= 90 else ""
    morceaux = re.split(r"\s+[·•|]\s+|\s+[-–]\s+", entreprise, maxsplit=1)
    if len(morceaux) == 2:
        entreprise, lieu = morceaux
    if len(titre) > 200 or len(entreprise) > 120:
        return None
    return {"url": url, "titre": titre, "entreprise": entreprise, "lieu": lieu}


def _depuis_texte(texte: str) -> list[dict]:
    """Version texte de LinkedIn : poste, entreprise, lieu, puis « View job: https://… »."""
    fiches, bloc = [], [[]]
    for ligne in texte.splitlines():
        ligne = ligne.strip()
        lien = next((l for u in re.findall(r"https?://\S+", ligne) if (l := lien_offre(u))), None)
        if lien:
            # Le dernier paragraphe utile avant le lien : le premier peut être l'introduction du mail.
            for paragraphe in reversed(bloc):
                if fiche := _fiche(lien, paragraphe):
                    fiches.append(fiche)
                    break
            bloc = [[]]
        elif not ligne:
            bloc.append([])
        elif re.fullmatch(r"[-_=]{5,}", ligne):
            bloc = [[]]
        else:
            bloc[-1].append(ligne)
    return fiches


def _depuis_html(html: str) -> tuple[list[dict], list[tuple[str, str]]]:
    p = _Lignes()
    p.feed(html)
    p.close()
    p.finir()
    fiches, url, lignes, vues = [], None, [], set()
    for texte, lien in [*p.lignes, ("", "fin")]:
        offre = lien_offre(lien) if lien and lien != "fin" else None
        if lien == "fin" or (offre and offre != url and offre not in vues):
            if url and (fiche := _fiche(url, lignes)):
                fiches.append(fiche)
            url, lignes = offre, []
            vues.add(offre)
        if url:
            lignes.append(texte)
    return fiches, [(t, l) for t, l in p.lignes if l]


def lire_mail(brut: bytes) -> tuple[list[dict], bool]:
    """Offres d'un mail, et vrai si le mail en annonçait sans qu'on sache les lire."""
    m = message_from_bytes(brut, policy=policy.default)
    # L'en-tête brut : une fois analysé, un expéditeur mal écrit perd justement l'adresse qui le trahit.
    source = expediteur(" ".join(str(v) for k, v in m.raw_items() if k.lower() == "from"))
    if not source:
        return [], False
    corps = {}
    for genre in ("plain", "html"):
        partie = m.get_body((genre,))
        try:
            corps[genre] = partie.get_content() if partie else ""
        except (LookupError, ValueError):  # Jeu de caractères inconnu.
            corps[genre] = partie.get_payload(decode=True).decode("utf-8", "replace")
    du_html, liens = _depuis_html(corps["html"])
    du_texte = _depuis_texte(corps["plain"])
    fiches = (du_texte or du_html) if source == "LinkedIn" else (du_html or du_texte)
    if not fiches and source == "Indeed" and (objet := OBJET.match(str(m["Subject"] or "").strip())):
        # Mail pour une seule offre : le lien passe par une adresse de suivi, le poste est dans l'objet.
        lien = next((l for t, l in liens if VOIR.match(t) and l.startswith("https://") and _dans((urlsplit(l).hostname or ""), "indeed.com")), None)
        if lien:
            fiches = [{"url": lien, "lieu": "", **objet.groupdict()}]
    offres = {f["url"]: {**f, "source": source, "description": "", "eligible": eligibilite([f["lieu"]])} for f in fiches}
    for o in offres.values():
        # Tu as choisi la zone en créant l'alerte : un lieu hors Madagascar est à vérifier, pas à écarter.
        if o["eligible"] == "non":
            o["eligible"] = "inconnu"
    promis = any(lien_offre(l) for _, l in liens) or any(lien_offre(u) for u in re.findall(r"https?://\S+", corps["plain"]))
    return list(offres.values()), promis and not offres


def lire_boite() -> tuple[list[dict], int, int]:
    """Offres des 8 derniers jours, nombre de mails lus, nombre de mails non compris."""
    offres, lus, rates = {}, 0, 0
    for brut in gmail.lire(REQUETE):
        trouvees, rate = lire_mail(brut)
        lus, rates = lus + 1, rates + rate
        offres.update({o["url"]: o for o in trouvees})
    return list(offres.values()), lus, rates


def collecter() -> list[dict]:
    offres, _, rates = lire_boite()
    if rates and not offres:
        raise AlertesIllisibles(f"{rates} mails d'alerte dont la présentation n'est pas reconnue")
    return offres


def sources() -> dict:
    return {NOM: collecter} if gmail.lecture_permise() else {}
