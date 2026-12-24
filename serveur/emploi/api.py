"""API de l'application Expo, et page de contrôle du tri."""
import json
import threading
import time
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, HttpUrl

from . import acces, base, candidature, collecte, profil, score
from .texte import date_limite, html_vers_texte

app = FastAPI(title="Workflow Emploi")


@app.middleware("http")
async def controler_acces(request: Request, suite):
    if not acces.autorise(request.client and request.client.host, request.url.hostname, request.headers.get("X-Code")):
        return JSONResponse({"detail": "Code d'accès manquant ou incorrect"}, 401)
    return await suite(request)


app.add_middleware(GZipMiddleware, minimum_size=1000)
# L'aperçu web de l'application, pendant le développement. Aucun autre site n'est accepté.
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:8082"], allow_methods=["*"], allow_headers=["*"])
DOSSIER = Path(__file__).resolve().parent.parent
app.mount("/polices", StaticFiles(directory=DOSSIER / "polices"))
app.include_router(candidature.routes)
verrou = threading.Lock()

Liste = Literal["nouvelles", "expirent", "a_verifier", "toutes", "a_noter"]


def lister(cx, liste: str, jours: int = 7) -> list[dict]:
    """Offres ouvertes à Madagascar et non expirées, de la meilleure à la moins bonne."""
    t = base.maintenant()
    maintenant, debut, fin = base.iso(t), base.iso(t - timedelta(days=jours)), base.iso(t + timedelta(days=jours))
    # Une offre reçue par mail n'a pas de date de fin : sans annonce collée, elle disparaît après 3 semaines.
    ancienne = base.iso(t - timedelta(days=21))
    condition = {
        "nouvelles": "publiee_le >= :debut",
        "expirent": "echeance <= :fin",
        "a_verifier": "(publiee_le IS NULL OR eligible = 'inconnu')",
        # Sans le texte de l'annonce, il n'y a rien à juger.
        "a_noter": "description != ''",
    }.get(liste, "1")
    filtre = f"(echeance IS NULL OR echeance >= :maintenant) AND (description != '' OR vue_le >= :ancienne) AND {condition}"
    fixe = liste == "a_noter" and cx.execute("SELECT 1 FROM echantillon LIMIT 1").fetchone()
    if fixe:  # Une offre déjà notée compte encore après son expiration.
        filtre = f"id IN (SELECT offre_id FROM echantillon) AND (pertinente IS NOT NULL OR {filtre})"
    lignes = cx.execute(f"""
        SELECT * FROM (
            SELECT o.*, s.total, s.detail, r.pertinente,
                   CASE WHEN date_limite IS NULL OR fin_annonce < date_limite THEN fin_annonce
                        ELSE date_limite END AS echeance
            FROM offre o JOIN score s ON s.offre_id = o.id LEFT JOIN retour r ON r.offre_id = o.id
            WHERE eligible != 'non')
        WHERE {filtre}
        ORDER BY total DESC, publiee_le DESC, id""",
        {"maintenant": maintenant, "debut": debut, "fin": fin, "ancienne": ancienne}).fetchall()
    if liste == "a_noter" and not fixe:
        # 30 offres du haut, et 20 réparties dans le reste pour repérer les bonnes offres mal classées.
        reste = lignes[30:]
        lignes = lignes[:30] + reste[::max(1, len(reste) // 20)][:20]
        if len(lignes) == 50:
            cx.executemany("INSERT OR IGNORE INTO echantillon VALUES (?)", [(l["id"],) for l in lignes])
            cx.commit()
    liens = {}
    for l in cx.execute("SELECT * FROM offre_source ORDER BY source"):
        liens.setdefault(l["offre_id"], []).append({"source": l["source"], "url": l["url"]})
    return [{
        **{c: l[c] for c in ("id", "titre", "entreprise", "description", "lieu", "eligible", "contrat",
                             "publiee_le", "fin_annonce", "date_limite", "echeance")},
        "pertinente": None if l["pertinente"] is None else bool(l["pertinente"]),
        "score": json.loads(l["detail"]), "liens": liens.get(l["id"], []),
    } for l in lignes]


def a_noter(cx) -> list[dict]:
    """Celles qui restent d'abord, dans un ordre fixe qui ne trahit pas le score : il influencerait la note."""
    return sorted(lister(cx, "a_noter"), key=lambda o: (o["pertinente"] is not None, o["id"] * 7919 % 10007))


def mesurer(cx) -> dict:
    offres = lister(cx, "a_noter")
    haut = offres[:10]
    return {
        "total": len(offres),
        "notees": sum(o["pertinente"] is not None for o in offres),
        "pertinentes": sum(o["pertinente"] is True for o in offres),
        "haut_pertinentes": sum(o["pertinente"] is True for o in haut),
        "haut_non_notees": sum(o["pertinente"] is None for o in haut),
    }


@app.get("/")
def page():
    return FileResponse(DOSSIER / "page.html")


@app.get("/api/offres")
def offres(liste: Liste = "nouvelles"):
    with closing(base.ouvrir()) as cx:
        return a_noter(cx) if liste == "a_noter" else lister(cx, liste)


@app.get("/api/synchro")
def synchro():
    """Tout ce que le téléphone garde pour fonctionner hors connexion, en une seule réponse."""
    with closing(base.ouvrir()) as cx:
        # Les listes liées aux dates sont calculées par le téléphone : elles restent justes hors connexion.
        return {"faite_le": base.iso(base.maintenant()), "offres": lister(cx, "toutes"),
                "a_noter": [o["id"] for o in a_noter(cx)], "mesure": mesurer(cx),
                "sources": lire_sources(cx), "profil": profil.pour_application(),
                "candidatures": candidature.suivi(cx), "services": candidature.services(cx), "en_cours": verrou.locked()}


def lire_sources(cx) -> list[dict]:
    return [dict(s) for s in cx.execute("SELECT source, max(faite_le) AS faite_le, recues, erreur FROM collecte GROUP BY source")]


@app.get("/api/etat")
def etat(minimum: int = 50):
    with closing(base.ouvrir()) as cx:
        # Pastilles du menu : ce qui attend une action.
        compteurs = {l: sum(o["score"]["total"] >= minimum for o in lister(cx, l)) for l in ("expirent", "a_verifier")}
        mesure = mesurer(cx)
        compteurs["a_noter"] = mesure["total"] - mesure["notees"]
        return {"sources": lire_sources(cx), "mesure": mesure, "compteurs": compteurs, "en_cours": verrou.locked()}


class Retour(BaseModel):
    pertinente: bool | None  # None retire la note.


@app.post("/api/offres/{offre_id}/retour")
def retour(offre_id: int, r: Retour):
    with closing(base.ouvrir()) as cx:
        if not cx.execute("SELECT 1 FROM offre WHERE id = ?", (offre_id,)).fetchone():
            raise HTTPException(404, "Offre introuvable")
        if r.pertinente is None:
            cx.execute("DELETE FROM retour WHERE offre_id = ?", (offre_id,))
        else:
            cx.execute("INSERT OR REPLACE INTO retour VALUES (?, ?, ?)",
                       (offre_id, r.pertinente, base.iso(base.maintenant())))
        cx.commit()
        return mesurer(cx)


class AjoutManuel(BaseModel):
    offre_id: int | None = None  # Offre reçue par mail, à compléter avec son annonce.
    titre: str = Field(min_length=2, max_length=200)
    entreprise: str = Field(min_length=1, max_length=200)
    texte: str = Field(min_length=30, max_length=50_000)
    url: HttpUrl
    lieu: str = "Madagascar"
    publiee_le: datetime | None = None
    fin_annonce: datetime | None = None


@app.post("/api/offres")
def ajouter(a: AjoutManuel):
    texte = html_vers_texte(a.texte)
    with closing(base.ouvrir()) as cx:
        o = {"source": "Ajout manuel", "url": str(a.url), "titre": a.titre.strip(), "entreprise": a.entreprise.strip(),
             "description": texte, "lieu": a.lieu, "eligible": "oui", "publiee_le": a.publiee_le,
             "fin_annonce": a.fin_annonce, "date_limite": date_limite(texte)}
        offre_id = a.offre_id or base.enregistrer(cx, o)
        if a.offre_id and not base.completer(cx, a.offre_id, o):
            raise HTTPException(404, "Offre introuvable")
        o = dict(cx.execute("SELECT * FROM offre WHERE id = ?", (offre_id,)).fetchone())
        s = score.noter(o, score.charger_profil())
        base.enregistrer_score(cx, offre_id, s)
        cx.commit()
        return {"id": offre_id, "score": s}


def a_collecter(cx, heures: int = 12) -> bool:
    derniere = cx.execute("SELECT max(faite_le) FROM collecte").fetchone()[0]
    return not derniere or derniere < base.iso(base.maintenant() - timedelta(hours=heures))


def collecter_regulierement():
    """Tant que le serveur tourne, deux recherches par jour : le téléphone peut alors signaler les nouveautés."""
    while True:
        with closing(base.ouvrir()) as cx:
            besoin = a_collecter(cx)
        if besoin and verrou.acquire(blocking=False):
            en_arriere_plan(collecte.collecter)
        time.sleep(1800)


class Actualiser(BaseModel):
    pass


def en_arriere_plan(travail) -> dict:
    """Lance une tâche longue. Le verrou doit déjà être pris ; il est rendu à la fin."""
    def executer():
        try:
            with closing(base.ouvrir()) as cx:
                travail(cx)
        finally:
            verrou.release()

    threading.Thread(target=executer, daemon=True).start()
    return {"en_cours": True}


def prendre_verrou():
    if not verrou.acquire(blocking=False):
        raise HTTPException(409, "Une mise à jour des offres est déjà en cours. Réessaie dans une minute.")


@app.post("/api/collecte")
def actualiser(_: Actualiser):
    prendre_verrou()
    return en_arriere_plan(collecte.collecter)


class Profil(BaseModel):
    annees_experience: int = Field(ge=0, le=50)
    competences: dict[str, Annotated[str, Field(min_length=3, max_length=300)]] = Field(min_length=1)
    cibles: list[str]


@app.put("/api/profil")
def modifier_profil(p: Profil):
    prendre_verrou()
    try:
        profil.modifier(p.annees_experience, p.competences, p.cibles)
    except Exception as e:
        verrou.release()
        if isinstance(e, ValueError):
            raise HTTPException(422, str(e))
        raise
    return en_arriere_plan(collecte.renoter)
