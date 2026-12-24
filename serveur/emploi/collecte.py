"""Interroge les sources en parallèle, puis enregistre et note les offres."""
from concurrent.futures import ThreadPoolExecutor

from . import alertes, base, score, sources


def renoter(cx) -> int:
    profil = score.charger_profil()
    # Les offres fermées à Madagascar ne sont jamais affichées : inutile de les noter.
    offres = cx.execute("SELECT * FROM offre WHERE eligible != 'non'").fetchall()
    for o in offres:
        base.enregistrer_score(cx, o["id"], score.noter(dict(o), profil))
    cx.commit()
    return len(offres)


def _essayer(fonction):
    try:
        return fonction(), None
    except Exception as e:  # Une source en panne ne doit pas arrêter les autres.
        return [], f"{type(e).__name__} : {e}"[:300]


def collecter(cx, choix=None) -> dict:
    choix = choix or {**sources.SOURCES, **alertes.sources()}
    with ThreadPoolExecutor(len(choix)) as pool:
        resultats = dict(zip(choix, pool.map(_essayer, choix.values())))
    bilan = {}
    for nom, (offres, erreur) in resultats.items():
        for o in offres:
            base.enregistrer(cx, o)
        cx.execute("INSERT INTO collecte VALUES (?, ?, ?, ?)", (nom, base.iso(base.maintenant()), len(offres), erreur))
        bilan[nom] = {"recues": len(offres), "erreur": erreur}
    cx.commit()
    renoter(cx)
    return bilan
