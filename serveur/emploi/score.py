"""Score sur 100, calculé par des règles : même offre, même profil, même résultat."""
import json
import re
from pathlib import Path

from .competences import PROCHES, reperer
from .texte import langue, normaliser, sans_accents

DOSSIER = Path(__file__).resolve().parent.parent
EXEMPLE = DOSSIER / "profil.exemple.json"

SOUHAITE = re.compile(r"(?i)nice[- ]to[- ]have|bonus|\bpreferred\b|good to have|would be (?:a |an )?(?:plus|advantage)|"
                      r"\b(?:a|is a|big|strong) plus\b|serait un plus|est un plus|atouts?\b|souhaite|apprecie")
RUBRIQUE = re.compile(r"(?i)^(?:requirements?|qualifications?|responsibilit|what you|who you|about|your |you |must|"
                      r"we offer|benefits|profil|missions?|competences|why |how to)")
ANNEES = re.compile(r"(?i)(\d{1,2})\s*(?:\+|plus)?\s*(?:(?:-|–|to|a)\s*(\d{1,2})\s*\+?\s*)?(?:years?|yrs?|ans)\b(.{0,60})")
DIRIGEANT = re.compile(r"\b(lead|staff|principal|head|architect|director|manager|expert)\b")
SENIOR = re.compile(r"(?<!mid )\b(senior|sr)\b")
JUNIOR = re.compile(r"\b(junior|jr|entry level|graduate|associate)\b")
STAGE = re.compile(r"\b(intern|internship|stage|stagiaire|alternance|working student)\b")
RESTRICTION = re.compile(
    r"(?i)(?:must (?:be|reside|live|work)|(?:only )?(?:open|available) (?:only )?to|applicants? must|you (?:are|live|reside)|candidates? (?:must|based|located))"
    r"[^.\n]{0,40}\b(?:based|located|resid\w+|living|live|authori[sz]ed to work|citizens?|candidates|work)\b[^.\n]{0,30}"
    r"\b(?:the US|U\.?S\.?A?|United States|UK|United Kingdom|EU|European Union|Europe|Canada|LATAM|Latin America|India|Philippines|Australia|Germany|Brazil|Poland)\b")


TITRE_RESTREINT = re.compile(r"(?i)(?<!non-)(?<!non )\b(US|USA|UK|EU|Europe|LATAM|Canada|India|Philippines|Brazil)\b")
# Des missions d'entraînement d'IA payées à la tâche se présentent comme des postes de développement.
TACHE_IA = re.compile(
    r"(?i)\bpaid per (?:accepted )?task|\$\s?\d+ per (?:accepted )?task|time per task|output-based|"
    r"(?:contribute to|support|focused on) (?:an? |our )?ai training|ai training (?:and data annotation|data quality|experience is not|workflows)|"
    r"(?:review|evaluate) model-generated|ai trainer")
PAIEMENT = re.compile(r"(?i)(?:may |will |must )?(?:require (?:a )?(?:payment|deposit)|pay a (?:registration|training) fee|frais (?:de dossier|d'inscription))")
SECTEUR = re.compile(r"(?i)(?:significant|extensive|proven|deep|strong|\d\+? years(?: of)?)[^.\n]{0,30} experience (?:in|within) (?:the )?([\w-]+(?: [\w-]+)?) industry")
# Citées presque partout : elles disent peu de chose sur le métier.
BANALES = {"Git", "Agile", "Jira", "CI/CD", "Docker", "Kubernetes", "AWS", "GCP", "Azure"}


def charger_profil(chemin: Path | None = None) -> dict:
    """Le profil personnel reste hors du dépôt ; sans lui, on prend l'exemple."""
    personnel = DOSSIER / "profil.json"
    chemin = chemin or (personnel if personnel.exists() else EXEMPLE)
    return json.loads(chemin.read_text(encoding="utf-8"))


def _competences(o: dict) -> tuple[set[str], set[str]]:
    """Sépare le demandé du souhaité, ligne par ligne puis par rubrique."""
    demande, souhaite, dans_souhaite = reperer(o["titre"]), set(), False
    presentes = reperer(sans_accents(o["description"]))
    for ligne in o["description"].split("\n"):
        plate = sans_accents(ligne)
        titre_rubrique = len(ligne) < 70 and not ligne.endswith(".")
        if titre_rubrique and SOUHAITE.search(plate):
            dans_souhaite = True
        elif titre_rubrique and RUBRIQUE.match(plate):
            dans_souhaite = False
        (souhaite if dans_souhaite or SOUHAITE.search(plate) else demande).update(reperer(plate, presentes))
    return demande, souhaite - demande


def _contient(texte: str, termes: list[str]) -> list[str]:
    return [t for t in termes if re.search(rf"\b{re.escape(t)}s?\b", texte)]


def _annees(description: str) -> int | None:
    """Nombre d'années demandé : le plus élevé parmi les mentions d'expérience."""
    trouvees, texte = [], sans_accents(description)
    for m in ANNEES.finditer(texte):
        contexte = texte[max(0, m.start() - 40):m.start()] + m.group(3)
        if re.search(r"(?i)experien|minimum|at least|au moins|\+", contexte + m.group(0)) and int(m.group(1)) <= 15:
            trouvees.append(int(m.group(1)))
    return max(trouvees, default=None)


def noter(o: dict, profil: dict) -> dict:
    acquis = profil["competences"]
    demande, souhaite = _competences(o)
    titre, corps = normaliser(o["titre"]), normaliser(o["description"])
    alertes = []

    # Compétences, 40 points.
    poids = {**{c: 1.0 for c in demande}, **{c: 0.4 for c in souhaite}}
    # Une technologie du titre est le cœur du poste : elle compte triple.
    dans_titre = reperer(o["titre"])
    poids = {c: p * (0.3 if c in BANALES else 1) * (3 if c in dans_titre else 1) for c, p in poids.items()}
    valeur = {c: 1.0 if c in acquis else 0.5 if PROCHES.get(c) in acquis else 0.0 for c in poids}
    # Sous 4 compétences citées, l'annonce en dit trop peu pour donner le maximum.
    competences = 40 * sum(poids[c] * valeur[c] for c in poids) / max(sum(poids.values()), 4)

    # Missions, 20 points : l'intitulé d'abord, puis le vocabulaire de l'annonce.
    notes_cibles = {}
    for nom, c in profil["cibles"].items():
        if not c.get("active", True):
            continue
        t = 13 if _contient(titre, c["titres"]) else 6 if _contient(titre, c["titres_proches"]) else 0
        notes_cibles[nom] = t + min(7, 1.4 * len(_contient(corps, c["missions"])))
    cible = max(notes_cibles, key=notes_cibles.get)
    missions = notes_cibles[cible]

    # Expérience, 15 points. Un trop grand écart plafonne aussi le total : de bonnes
    # compétences ne compensent pas un poste de responsable.
    plafond = 100
    ans, a_moi = _annees(o["description"]), profil["annees_experience"]
    if ans is not None:
        ecart = ans - a_moi
        experience = 15 if ecart <= 0 else 11 if ecart == 1 else 6 if ecart <= 3 else 0
        if ecart > 0:
            alertes.append(f"{ans} ans d'expérience demandés")
        if ecart >= 3:
            plafond = 70 if ecart <= 4 else 55
    else:
        experience = 10
    if JUNIOR.search(titre):
        experience = max(experience, 13)
    elif DIRIGEANT.search(titre):
        experience, plafond = min(experience, 2), min(plafond, 55)
        alertes.append("Poste de responsable ou d'expert")
    elif SENIOR.search(titre):
        experience, plafond = min(experience, 5), min(plafond, 70)
        alertes.append("Poste de niveau senior")
    if STAGE.search(titre):
        experience = min(experience, 3)
        alertes.append("Stage ou alternance")

    # Lieu, 15 points.
    lieu = {"oui": 15, "inconnu": 7, "non": 0}[o["eligible"]]
    if o["eligible"] == "inconnu":
        alertes.append("Pays accepté non précisé")
    restriction = RESTRICTION.search(o["description"])
    if restriction and not re.search(r"(?i)africa|madagascar|worldwide|anywhere", restriction.group(0)):
        lieu = min(lieu, 3)
        alertes.append(f"Restriction possible : « {restriction.group(0)[:110].strip()} »")

    elif o["eligible"] != "non" and TITRE_RESTREINT.search(o["titre"]):
        lieu = min(lieu, 3)
        alertes.append("Le titre mentionne une zone géographique : à vérifier")

    # Langue, 10 points.
    l = langue(o["description"])
    note_langue = {"fr": 10, "en": 7, "?": 5}.get(l, 0)
    if l == "en" and re.search(r"(?i)(?:fluent|native|excellent|c1|c2)[^.\n]{0,25}english|english[^.\n]{0,25}(?:fluent|native|c1|c2)", o["description"]):
        note_langue = 4
        alertes.append("Anglais courant demandé")
    if l not in ("fr", "en", "?"):
        plafond = min(plafond, 40)
        alertes.append(f"Annonce rédigée dans une autre langue ({l})")

    # Nature de l'offre.
    if TACHE_IA.search(o["description"]) or TACHE_IA.search(o["titre"]):
        plafond = min(plafond, 45)
        alertes.insert(0, "Mission à la tâche pour entraîner une IA, pas un vrai poste")
    if PAIEMENT.search(o["description"]):
        plafond = min(plafond, 20)
        alertes.insert(0, "Attention : l'annonce parle d'un paiement à faire par le candidat")
    secteur = SECTEUR.search(o["description"])
    if secteur and not re.search(r"(?i)software|tech|\bit\b|data", secteur.group(1)):
        plafond = min(plafond, 60)
        alertes.append(f"Expérience du secteur demandée : {secteur.group(1)}")

    detail = {"competences": competences, "missions": missions, "experience": experience, "lieu": lieu, "langue": note_langue}
    # Le métier ne correspond à aucune cible : le reste ne doit pas compenser.
    if missions < 6:
        detail = {k: v * 0.7 for k, v in detail.items()}
    detail = {k: round(v) for k, v in detail.items()}
    # Une réalisation concrète passe avant une compétence seulement citée dans un CV.
    tri = sorted(poids, key=lambda c: (-poids[c], "cité" in acquis.get(c, ""), c))
    return {
        "total": min(sum(detail.values()), plafond), "plafond": plafond if plafond < 100 else None, "cible": cible, "cv": profil["cibles"][cible]["cv"], "detail": detail,
        "atouts": [{"competence": c, "preuve": acquis[c], "demande": c in demande} for c in tri if c in acquis],
        "manques": [{"competence": c, "proche": PROCHES[c] if valeur[c] else None, "demande": c in demande}
                    for c in tri if c not in acquis],
        "alertes": alertes,
    }
