"""Une fonction par source. Chacune rend des offres au même format.

Seules des API publiques prévues pour cet usage sont appelées ici. Asako, LinkedIn
et Indeed interdisent la collecte automatique : ils passent par l'ajout manuel.
"""
import re
import time

import requests

from .texte import date_limite, html_vers_texte, lire_date, normaliser

ENTETES = {"User-Agent": "workflow-emploi/0.1 (usage personnel)"}
RECHERCHES = ["data engineer", "analytics engineer", "etl", "full stack developer", "react developer",
              "node developer", "python developer", "qa engineer", "test automation"]

MONDE = {"worldwide", "anywhere", "global", "anywhere in the world", "international"}
REGIONS = {"madagascar", "africa", "emea", "sub saharan africa", "east africa", "afrique"}


def eligibilite(lieux: list[str]) -> str:
    """Un poste à distance est-il ouvert depuis Madagascar ?"""
    noms = [n for n in (normaliser(re.sub(r"(?i)\bonly\b", "", l)) for l in lieux) if n]
    noms = [n for n in noms if n != "remote"]  # « Remote » seul ne dit pas d'où.
    if not noms:
        return "inconnu"
    if any(n in MONDE or n in REGIONS or re.search(r"\b(worldwide|anywhere|madagascar|africa|emea)\b", n)
           and "south africa" not in n for n in noms):
        return "oui"
    return "non"


def _get(url: str, **params):
    for essai in range(3):
        r = requests.get(url, params=params, headers=ENTETES, timeout=20)
        if r.status_code != 429:
            break
        attente = r.headers.get("Retry-After", "")
        time.sleep(min(int(attente) if attente.isdigit() else 5 * (essai + 1), 20))
    r.raise_for_status()
    return r.json()


def _offre(source, url, titre, entreprise, description, lieux, publiee, fin=None, contrat="", eligible=None):
    texte = html_vers_texte(description)
    return {
        "source": source, "url": url, "titre": html_vers_texte(titre), "entreprise": html_vers_texte(entreprise),
        "description": texte, "lieu": ", ".join(lieux), "eligible": eligible or eligibilite(lieux),
        "contrat": contrat, "publiee_le": lire_date(publiee), "fin_annonce": lire_date(fin),
        "date_limite": date_limite(texte),
    }


def himalayas(pages: int = 5) -> list[dict]:
    """Le filtre pays rend les postes ouverts à Madagascar, mondiaux compris."""
    offres = {}
    for q in RECHERCHES:
        for page in range(1, pages + 1):
            d = _get("https://himalayas.app/jobs/api/search", q=q, country="MG", sort="recent", page=page)
            for j in d["jobs"]:
                offres[j["guid"]] = _offre(
                    "Himalayas", j["applicationLink"], j["title"], j["companyName"], j["description"],
                    j["locationRestrictions"] or ["Worldwide"], j["pubDate"], j.get("expiryDate"),
                    j.get("employmentType") or "", eligible="oui")
            if page * 20 >= d["totalCount"]:
                break
            time.sleep(0.3)
    return list(offres.values())


def jobicy() -> list[dict]:
    offres = {}
    for tag in ["data", "python", "sql", "react", "typescript", "qa", "testing"]:
        for j in _get("https://jobicy.com/api/jobs", count=100, tag=tag).get("jobs", []):
            offres[j["id"]] = _offre(
                "Jobicy", j["url"], j["jobTitle"], j["companyName"], j["jobDescription"],
                [l.strip() for l in j["jobGeo"].split(",")], j["pubDate"], j.get("expiryDate"),
                ", ".join(j.get("jobType") or []))
        time.sleep(0.5)
    return list(offres.values())


def remotive() -> list[dict]:
    return [_offre("Remotive", j["url"], j["title"], j["company_name"], j["description"],
                   [l.strip() for l in j["candidate_required_location"].split(",")],
                   j["publication_date"], None, j.get("job_type") or "")
            for j in _get("https://remotive.com/api/remote-jobs")["jobs"]]


def remote_ok() -> list[dict]:
    # Le premier élément contient les conditions d'utilisation, pas une offre.
    return [_offre("Remote OK", j["url"], j["position"], j["company"], j["description"],
                   [j["location"]] if j.get("location") else [], j["date"])
            for j in _get("https://remoteok.com/api") if j.get("position") and j.get("company")]


SOURCES = {"Himalayas": himalayas, "Jobicy": jobicy, "Remotive": remotive, "Remote OK": remote_ok}
