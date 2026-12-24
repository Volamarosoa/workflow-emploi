"""API locale, base de la future application Expo, et page de contrôle du tri."""
import json
import threading
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, HttpUrl

from . import base, collecte, score
from .texte import date_limite, html_vers_texte

app = FastAPI(title="Workflow Emploi")
# Refuse les requêtes qu'un site web ferait passer pour locales.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])
DOSSIER = Path(__file__).resolve().parent.parent
app.mount("/polices", StaticFiles(directory=DOSSIER / "polices"))
verrou = threading.Lock()

Liste = Literal["nouvelles", "expirent", "a_verifier", "toutes", "a_noter"]


def lister(cx, liste: str, jours: int = 7) -> list[dict]:
    """Offres ouvertes à Madagascar et non expirées, de la meilleure à la moins bonne."""
    t = base.maintenant()
    maintenant, debut, fin = base.iso(t), base.iso(t - timedelta(days=jours)), base.iso(t + timedelta(days=jours))
    condition = {
        "nouvelles": "publiee_le >= :debut",
        "expirent": "echeance <= :fin",
        "a_verifier": "(publiee_le IS NULL OR eligible = 'inconnu')",
    }.get(liste, "1")
    lignes = cx.execute(f"""
        SELECT * FROM (
            SELECT o.*, s.total, s.detail, r.pertinente,
                   CASE WHEN date_limite IS NULL OR fin_annonce < date_limite THEN fin_annonce
                        ELSE date_limite END AS echeance
            FROM offre o JOIN score s ON s.offre_id = o.id LEFT JOIN retour r ON r.offre_id = o.id
            WHERE eligible != 'non')
        WHERE (echeance IS NULL OR echeance >= :maintenant) AND {condition}
        ORDER BY total DESC, publiee_le DESC, id""",
        {"maintenant": maintenant, "debut": debut, "fin": fin}).fetchall()
    if liste == "a_noter":
        # 30 offres du haut, et 20 réparties dans le reste pour repérer les bonnes offres mal classées.
        reste = lignes[30:]
        lignes = lignes[:30] + reste[::max(1, len(reste) // 20)][:20]
    liens = {}
    for l in cx.execute("SELECT * FROM offre_source ORDER BY source"):
        liens.setdefault(l["offre_id"], []).append({"source": l["source"], "url": l["url"]})
    return [{
        **{c: l[c] for c in ("id", "titre", "entreprise", "description", "lieu", "eligible", "contrat",
                             "publiee_le", "fin_annonce", "date_limite", "echeance")},
        "pertinente": None if l["pertinente"] is None else bool(l["pertinente"]),
        "score": json.loads(l["detail"]), "liens": liens.get(l["id"], []),
    } for l in lignes]


def mesurer(cx) -> dict:
    haut = lister(cx, "toutes")[:10]
    return {
        "notees": cx.execute("SELECT count(*) FROM retour").fetchone()[0],
        "haut_pertinentes": sum(o["pertinente"] is True for o in haut),
        "haut_non_notees": sum(o["pertinente"] is None for o in haut),
    }


@app.get("/")
def page():
    return FileResponse(DOSSIER / "page.html")


@app.get("/api/offres")
def offres(liste: Liste = "nouvelles"):
    with closing(base.ouvrir()) as cx:
        return lister(cx, liste)


@app.get("/api/etat")
def etat(minimum: int = 50):
    with closing(base.ouvrir()) as cx:
        # Pastilles du menu : ce qui attend une action.
        compteurs = {l: sum(o["score"]["total"] >= minimum for o in lister(cx, l)) for l in ("expirent", "a_verifier")}
        compteurs["a_noter"] = sum(o["pertinente"] is None for o in lister(cx, "a_noter"))
        sources = cx.execute("SELECT source, max(faite_le) AS faite_le, recues, erreur FROM collecte GROUP BY source")
        return {"sources": [dict(s) for s in sources], "mesure": mesurer(cx), "compteurs": compteurs, "en_cours": verrou.locked()}


class Retour(BaseModel):
    pertinente: bool


@app.post("/api/offres/{offre_id}/retour")
def retour(offre_id: int, r: Retour):
    with closing(base.ouvrir()) as cx:
        if not cx.execute("SELECT 1 FROM offre WHERE id = ?", (offre_id,)).fetchone():
            raise HTTPException(404, "Offre introuvable")
        cx.execute("INSERT OR REPLACE INTO retour VALUES (?, ?, ?)",
                   (offre_id, r.pertinente, base.iso(base.maintenant())))
        cx.commit()
        return mesurer(cx)


class AjoutManuel(BaseModel):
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
        offre_id = base.enregistrer(cx, {
            "source": "Ajout manuel", "url": str(a.url), "titre": a.titre.strip(), "entreprise": a.entreprise.strip(),
            "description": texte, "lieu": a.lieu, "eligible": "oui", "publiee_le": a.publiee_le,
            "fin_annonce": a.fin_annonce, "date_limite": date_limite(texte)})
        o = dict(cx.execute("SELECT * FROM offre WHERE id = ?", (offre_id,)).fetchone())
        s = score.noter(o, score.charger_profil())
        base.enregistrer_score(cx, offre_id, s)
        cx.commit()
        return {"id": offre_id, "score": s}


class Actualiser(BaseModel):
    pass


@app.post("/api/collecte")
def actualiser(_: Actualiser):
    if not verrou.acquire(blocking=False):
        raise HTTPException(409, "Une collecte est déjà en cours")

    def travail():
        try:
            with closing(base.ouvrir()) as cx:
                collecte.collecter(cx)
        finally:
            verrou.release()

    threading.Thread(target=travail, daemon=True).start()
    return {"en_cours": True}
